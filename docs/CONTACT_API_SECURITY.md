# Hajj Gateway Public Enquiry API – Security, Anti-Abuse, Reliability & Operations

This document describes the security controls, reliability architecture, spam classification engine, Dead-Letter Queue (DLQ) operations, manual Cloudflare/Apps Script configuration, and test verification for the Hajj Gateway enquiry pipeline (`hajj-contact-api`).

---

## 1. End-to-End Enquiry Processing Flow

1. **Public Form (`index.html`, `bn/index.html`, `js/script.js`)**:
   - Visitor completes the English or Bangla enquiry form and the Cloudflare Turnstile widget configured with `data-action="hajj_enquiry_submit"` (explicitly passed to `turnstile.render(..., { action })`).
   - An off-screen, `aria-hidden="true"`, `tabindex="-1"`, `autocomplete="nope"` honeypot field (`contactExt`) remains empty for human visitors and assistive technologies.
   - `js/script.js` performs basic client-side validation and submits a JSON `POST` request (including `contactExt` and `turnstileToken`) to `https://api.hajjgatewaybd.com/`.
2. **Cloudflare Edge (WAF Rate Limiting)**:
   - Cloudflare WAF Rate Limiting enforces distributed edge throttling on `POST` requests to `api.hajjgatewaybd.com` (`/`, `/api/enquiry`, `/enquiry`) before the Worker executes.
3. **Cloudflare Worker Producer (`worker/src/index.js` -> `fetch()`)**:
   - Enforces strict route/method whitelisting, `Content-Type: application/json`, and 32 KB actual body byte limit.
   - Extracts client IP solely from `CF-Connecting-IP` in production (never `X-Forwarded-For`).
   - Evaluates optional `RATE_LIMITER` binding (if configured) and per-isolate burst fallback.
   - Performs **fail-closed** Cloudflare Turnstile Siteverify verification validating:
     1. Secret key presence (`TURNSTILE_SECRET_KEY`),
     2. Siteverify token validity,
     3. Allowed `hostname` (`ALLOWED_TURNSTILE_HOSTNAMES`),
     4. Expected widget `action` (`EXPECTED_TURNSTILE_ACTION = "hajj_enquiry_submit"`).
   - Inspects honeypot field (`contactExt`) and rejects populated values with HTTP `400` without disclosing the mechanism.
   - Validates all schema fields, types, and international-compatible phone digit counts (`6–15` digits).
   - Performs a **read-only** keyed HMAC-SHA256 exact-replay check (`5`-minute window including `packageInterest` and normalized `message`) before queueing.
   - Computes keyed HMAC-SHA256 message/contact similarity fingerprints (`30`-minute window, bounded `250` entries) and runs the rule-based spam classifier (`worker/src/spamClassifier.js`, `v1.1.0`).
   - Enforces **mandatory queue persistence**:
     - If `ENQUIRY_QUEUE` is missing -> returns HTTP `503` (`queue_binding_missing`).
     - If `ENQUIRY_QUEUE.send()` throws -> returns HTTP `500` (`queue_send_failed`) and **does not** record replay or repetition fingerprints, allowing immediate legitimate retries.
     - Records replay & similarity fingerprints **only after** `ENQUIRY_QUEUE.send()` resolves, then returns HTTP `200` with `enquiryId`.
4. **Cloudflare Worker Queue Consumer (`worker/src/index.js` -> `queue()`)**:
   - Processes each message in its own isolated `try/catch` block so a single bad or failing message never aborts other valid messages in the batch.
   - **Full Trust-Boundary Re-Validation (`validateQueuePayload`)**: validates `enquiryId`, `name`, `phone`, `email`, `hajjYear`, `packageInterest`, `numPilgrims` (`1–50` integer), `heardAbout`, `referrerName`, `message` (`<= 2000` chars), `classification` (`NORMAL|SUSPICIOUS|SPAM`), `spamScore` (integer `>= 0`), and `spamReasons` (string array). Invalid/incomplete queue payloads are never sent to Apps Script; they are routed directly to `ENQUIRY_DLQ` (`invalid_queue_payload`) and acknowledged (or retried if DLQ send fails).
   - **Mandatory `APPS_SCRIPT_SECRET`**: if `env.APPS_SCRIPT_SECRET` is missing/empty, the consumer fails safely without sending an unauthenticated request, scheduling exponential backoff `retry()` (or routing to DLQ at attempt 5).
   - Applies CSV/spreadsheet formula-injection sanitization to all string values.
   - Sends the `application/x-www-form-urlencoded` payload (including `token`, `classification`, `spamScore`, and `spamReasons`) to Google Apps Script with a 10-second timeout.
   - Detects HTTP 401/403 authentication errors (`apps_script_auth_error`), HTTP 5xx errors (`apps_script_http_error`), malformed/HTML JSON responses (`apps_script_malformed_json`), and failed JSON status payloads.
   - **Recoverable Retries & Dead-Letter Queue (`hajj-enquiries-dlq` / `ENQUIRY_DLQ`)**:
     - Attempts `< 5`: calls `message.retry({ delaySeconds })` with exponential backoff (`15s, 30s, 60s, 120s`, capped at `300s`).
     - Attempt `>= 5`: publishes the full diagnostic dead-letter envelope (`deadLetteredAt`, `messageId`, `attempts`, `failureReason`, `details`, `enquiryId`, `payload`) to `ENQUIRY_DLQ` and calls `message.ack()` **only** after confirmed DLQ write. If `ENQUIRY_DLQ` is unbound or `send()` fails, calls `message.retry()` so Cloudflare's native `dead_letter_queue` retains the message without silent loss.
5. **Google Apps Script & Google Sheets**:
   - Records the enquiry in Google Sheets and triggers email notifications (requiring the manual Apps Script/Sheets updates in Section 10 below).

---

## 2. Spam Classification Rules & Scoring Thresholds (`v1.1.0`)

Implemented in `worker/src/spamClassifier.js` (`SPAM_CLASSIFIER_VERSION = "1.1.0"`). Classification runs **100% server-side**; any client-supplied `classification`, `spamScore`, or `spamReasons` are ignored.

### Thresholds

| Score Range | Classification | Meaning |
|---:|---|---|
| `0 – 2` | `NORMAL` | No meaningful spam indicators; process as a standard pilgrim enquiry. |
| `3 – 5` | `SUSPICIOUS` | Moderate indicators present; retain in record and flag for human review. |
| `6+` | `SPAM` | Strong evidence of unsolicited commercial/directory/SEO spam; isolate/label clearly in downstream workflow. |

### Rule Indicators

| Reason Code | Weight | Detection Logic |
|---|---:|---|
| `PROMOTIONAL_PHRASE` | `+3` | Matches unsolicited commercial/B2B/directory/SEO patterns (e.g., `"free listing"`, `"catalog registration"`, `"quick registration link"`, `"travel directory"`, `"claim your listing"`, `"seo service"`, `"backlinks"`, `"boost your business"`). |
| `MULTIPLE_PROMOTIONAL_PHRASES` | `+2` (bonus) | Added when 2 or more distinct promotional patterns match in the same submission. |
| `EXTERNAL_PROMOTIONAL_URL` | `+2` | External URL (excluding trusted Hajj/map domains) containing promotional/registration paths or query params (`/register`, `/listing`, `/directory`, `/claim`, `ref=`, `utm_`), URL shorteners (`bit.ly`, `tinyurl.com`, etc.), or accompanied by promotional/vendor-pitch context or multiple untrusted links without genuine pilgrimage intent. |
| `UNRELATED_PROMOTIONAL_CONTEXT` | `+3` | Triggers on positive B2B/vendor pitch phrasing (`hasVendorPitch`), promotional phrases lacking genuine pilgrimage intent, OR strong multi-phrase + promo-URL pitches attempting keyword stuffing. Generic commercial words (`"package"`, `"registration"`, `"hotel"`, `"2027"`) are **no longer** treated as pilgrimage intent, preventing spammers from bypassing detection via keyword stuffing. Empty or short normal messages are **never** penalized merely for omitting a keyword. |
| `ARTIFICIAL_PHONE` | `+1` | Weak indicator only (`+1`, never conclusive SPAM) for identical digits (`0000000000`), very low digit entropy (`<= 2` unique digits across 8+ digits), 7+ sequential digits (`1234567`), or `55501xx` dummy ranges. Overseas/international numbers remain fully supported. |
| `REPEATED_MESSAGE_CONTENT` | `+2` | Normalized message (`>= 25` chars) matches keyed HMAC-SHA256 message digest or has `>= 0.75` salted 3-word shingle Jaccard similarity with a recent submission from a different keyed contact digest within 30 minutes. |
| `COMMERCIAL_SENDER_PATTERN` | `+1` | Weak indicator for disposable email domains (`mailinator.com`, etc.) or commercial outreach local-part prefixes (`seo@`, `marketing@`, `outreach@`, `directory@`, `listings@`, `noreply@`). |

### False-Positive Safeguards & Non-Discarding Policy

- `SUSPICIOUS` and `SPAM` submissions are **never silently discarded** at the Worker stage; sanitized enquiry content is queued and flagged with `classification`, `spamScore`, and `spamReasons` so false-positive investigations remain possible.
- Submissions are **never** classified as `SUSPICIOUS` or `SPAM` solely because:
  - The sender is outside Bangladesh or uses an international phone number / foreign email domain.
  - `packageInterest` is `none` (`Undecided / Custom Request`) or `heardAbout` is `Other`.
  - The message is written in Bangla or another non-English language.
  - The message includes an ordinary URL alongside genuine pilgrimage context.
  - A sequential phone number appears alone without other spam signals.

---

## 3. Turnstile Action & Fail-Closed Configuration

- **Frontend (`index.html`, `bn/index.html`, `js/script.js`)**:
  - Both English and Bangla `#turnstile-widget` elements declare `data-action="hajj_enquiry_submit"`.
  - `renderTurnstileWidget()` in `js/script.js` reads `data-action` (defaulting to `'hajj_enquiry_submit'`) and passes `action` to `window.turnstile.render(...)`.
- **Worker (`worker/wrangler.toml`, `worker/src/index.js`)**:
  - `ENVIRONMENT` defaults to `"production"`.
  - `ALLOWED_TURNSTILE_HOSTNAMES` defaults to `"hajjgatewaybd.com,www.hajjgatewaybd.com"`.
  - `EXPECTED_TURNSTILE_ACTION` defaults to `"hajj_enquiry_submit"`.
  - **Fail-Closed Rule**:
    - If `env.TURNSTILE_SECRET_KEY` is missing/empty in any non-development environment (even if `ALLOW_DEV_TURNSTILE_BYPASS="true"` is accidentally set), requests **always fail closed** with HTTP `503` (`turnstile_config_missing`).
    - Development bypass works **only** when `ENVIRONMENT = "development"` AND `ALLOW_DEV_TURNSTILE_BYPASS = "true"` are both explicitly configured in local dev (`.dev.vars`).
  - **Siteverify Response Checks**:
    - 5-second timeout (`AbortSignal.timeout(5000)`); upstream/network/HTTP non-2xx/malformed-JSON errors return HTTP `503` (`turnstile_service_error`).
    - Rejected/missing/expired tokens return HTTP `403` (`turnstile_failed`).
    - Missing or mismatched `outcome.hostname` returns HTTP `403` (`turnstile_hostname_mismatch`).
    - Missing or mismatched `outcome.action` returns HTTP `403` (`turnstile_action_mismatch`).

---

## 4. Keyed Fingerprinting & Privacy-Safe Logging

- **Keyed HMAC-SHA256 (`hmacSha256Hex`)**:
  - Replay digests (`computeSubmissionHash`), normalized message digests (`msgHash`), and contact digests (`contactHash`) use WebCrypto HMAC-SHA256 keyed with `env.FINGERPRINT_HMAC_KEY` (when configured as a Worker secret) or an isolate-ephemeral CSPRNG 32-byte `CryptoKey` fallback, plus a per-isolate CSPRNG 32-bit salt for 3-word similarity shingles.
  - Because hashes are keyed rather than unsalted SHA-256, stored digests in isolate memory cannot be matched via offline dictionary/rainbow attacks on emails or phone numbers.
  - Memory maps remain strictly bounded (`MAX_RATE_LIMIT_ENTRIES = 2000`, `MAX_REPLAY_ENTRIES = 2000`, `MAX_TRACKED_MESSAGES = 250`) and TTL-expired (`10m`, `5m`, `30m`).
- **Never logged**: `TURNSTILE_SECRET_KEY`, `APPS_SCRIPT_SECRET`, `FINGERPRINT_HMAC_KEY`, `turnstileToken`, raw `message`, raw `email`, or raw `phone`.

---

## 5. Dead-Letter Queue (DLQ) Architecture & Operational Recovery Procedure

### Configuration (`worker/wrangler.toml`)
- Primary queue: `hajj-enquiries` (`binding = "ENQUIRY_QUEUE"`), consumer configured with `max_retries = 5` and `dead_letter_queue = "hajj-enquiries-dlq"`.
- Dead-letter queue: `hajj-enquiries-dlq` (`binding = "ENQUIRY_DLQ"`).

### Why This Prevents Silent Data Loss
Previously, reaching attempt 5 or encountering upstream/validation failures could silently acknowledge and drop messages. Now:
1. Transient failures (`APPS_SCRIPT_SECRET` missing, HTTP 401/403/5xx, malformed JSON, network timeouts) retry up to attempt 5 with exponential backoff (`15s -> 30s -> 60s -> 120s`).
2. At attempt 5 (or immediately for `invalid_queue_payload`), the consumer writes a structured envelope (`deadLetteredAt`, `messageId`, `attempts`, `failureReason`, `details`, `enquiryId`, `payload`) to `ENQUIRY_DLQ` and only calls `message.ack()` once `ENQUIRY_DLQ.send()` resolves.
3. If `ENQUIRY_DLQ.send()` fails or is unbound, the consumer calls `message.retry()` rather than acknowledging, delegating preservation to Cloudflare's native `dead_letter_queue`.

### Operational Recovery Procedure
1. **Monitor**: Alert on Worker logs matching `event: "queue_dead_lettered"` or `event: "queue_max_attempts_retry_dlq"`, or non-zero queue depth on `hajj-enquiries-dlq` in Cloudflare Dashboard (**Workers & Pages → Queues → `hajj-enquiries-dlq`**).
2. **Inspect**: Identify the root cause from `failureReason` (`apps_script_auth_error`, `apps_script_malformed_json`, `apps_script_http_error`, `apps_script_secret_missing`, or `invalid_queue_payload`) and inspect the DLQ message body (temporarily attach a read-only consumer or pull via Cloudflare Queue HTTP pull consumer / dashboard preview).
3. **Remediate Root Cause**:
   - `apps_script_auth_error` / `apps_script_secret_missing`: rotate/set `APPS_SCRIPT_SECRET` via `wrangler secret put APPS_SCRIPT_SECRET` to match Google Apps Script.
   - `apps_script_malformed_json` / `apps_script_http_error`: verify Google Apps Script Web App deployment permissions ("Who has access: Anyone") and execution logs.
4. **Replay**: Once fixed, re-submit valid dead-lettered `payload` objects back into `hajj-enquiries` (or manually append into Google Sheets using the preserved `enquiryId` and fields) and acknowledge them from `hajj-enquiries-dlq`.

---

## 6. Rate Limiting & Cloudflare WAF Configuration

- **In-Worker Memory Fallback**: Tracks up to 2,000 IPs per isolate (`5` requests / `10` minutes) and is intended strictly as a per-isolate burst fallback. Supports optional `env.RATE_LIMITER` binding if provisioned.
- **Primary Distributed Control (Manual Cloudflare Dashboard Setup Required)**:
  Configure a WAF Rate Limiting Rule (**Security → WAF → Rate limiting rules → Create rule**) on zone `hajjgatewaybd.com`:
  - **Rule Name**: `Protect Hajj Enquiry API POST`
  - **Expression**:
    ```text
    (http.host eq "api.hajjgatewaybd.com" and http.request.method eq "POST" and http.request.uri.path in {"/" "/api/enquiry" "/enquiry"})
    ```
  - **Characteristic**: `IP`
  - **Threshold / Period**:
    - **Cloudflare Free Plan**: `3` requests per `10 seconds`, Action `Block` (`1 minute`).
    - **Pro / Business / Enterprise Plan**: `5` requests per `10 minutes` (`600` seconds), Action `Managed Challenge`.

---

## 7. Honeypot Implementation

- Both `index.html` and `bn/index.html` include `<div class="hp-field-wrap" aria-hidden="true">` with `<input type="text" id="form-contact-ext" name="contactExt" value="" tabindex="-1" autocomplete="nope">`.
- `css/style.css` hides `.hp-field-wrap` using off-screen positioning, `1px × 1px`, `overflow: hidden`, `opacity: 0`, `pointer-events: none`, and `clip-path: inset(50%)`.
- `worker/src/index.js` rejects populated `contactExt` submissions with HTTP `400` and a generic message without exposing the honeypot check or enqueueing the request.

---

## 8. Testing Methodology & Results

Automated tests in `worker/tests/worker.test.mjs` were executed locally with Node.js v22 (`node --test --test-reporter=spec worker/tests/worker.test.mjs`), mocking `globalThis.fetch` for Turnstile Siteverify and Google Apps Script HTTP calls and using in-memory `ENQUIRY_QUEUE` / `ENQUIRY_DLQ` stubs:

- **Legitimate Enquiry Tests (`A1–A7`)**: All 7 passed (`200 OK`, `classification: NORMAL`, `spamScore: 0`), including BD local phone, overseas `+44` phone & foreign domain, `Undecided` package, `Other` referral, ordinary URL with pilgrimage context, Bangla enquiry, and long accessibility enquiry.
- **Spam Classification Tests (`B1–B8`)**: All 8 passed, covering the **Tourist Sun** regression test case, directory/catalog ads, SEO pitch mentioning Hajj agency, external registration URL pitch, repeated promotional submissions with modified contact info, sequential/artificial phone strictly as weak `+1` indicator, combined multi-indicator `SPAM`, and **commercial keyword-stuffing evasion** (`"hotel package and registration for 2027"` still classified `SPAM`).
- **Security, Turnstile, Reliability & Queue Consumer Tests (`C1–C22`)**: All 22 passed (`37/37` total), verifying:
  - Missing/invalid/expired Turnstile tokens, hostname mismatch, **Turnstile action mismatch** (wrong or missing action -> `403`), and **dev-only bypass restriction** (ignored in `production`, allowed only with `ENVIRONMENT="development"` + `ALLOW_DEV_TURNSTILE_BYPASS="true"`).
  - Fail-closed missing Turnstile secret (`503`) and Siteverify outage (`503`).
  - Honeypot rejection (`400`, no mechanism disclosure).
  - Exact replay (`409`), rate limiters (`429`), malformed JSON (`400`), schema validation (`400`), oversized payload (`413`), invalid route/method (`404`/`405`), and forged classification override.
  - **Missing `ENQUIRY_QUEUE` binding (`503`)** and **`ENQUIRY_QUEUE.send()` failure (`500`) followed by successful legitimate retry (`200`, not blocked by `409` or `REPEATED_MESSAGE_CONTENT`)**.
  - **Missing `APPS_SCRIPT_SECRET` (`retry()` / DLQ without unauthenticated fetch)**, **invalid/incomplete queue payloads routed to `ENQUIRY_DLQ`**, **Apps Script 401/403 auth errors**, **Apps Script malformed HTML/JSON responses**, **DLQ routing at attempt 5 & `retry()` fallback when `ENQUIRY_DLQ` fails**, **mixed-batch isolation** (valid messages `ack()` cleanly even when other messages fail/DLQ in the same batch), and **keyed HMAC fingerprinting fallback**.

---

## 9. Deployment Prerequisites & Cloudflare Configuration Changes Required

Before deploying the updated Worker (`wrangler deploy` inside `worker/`):

1. **Create the Dead-Letter Queue in Cloudflare** (one-time setup):
   ```bash
   wrangler queues create hajj-enquiries-dlq
   ```
   *(Ensure `hajj-enquiries` already exists; `worker/wrangler.toml` already binds `ENQUIRY_QUEUE`, `ENQUIRY_DLQ`, `max_retries = 5`, and `dead_letter_queue = "hajj-enquiries-dlq"`.)*
2. **Verify Required Worker Secrets on `hajj-contact-api`**:
   ```bash
   wrangler secret put TURNSTILE_SECRET_KEY
   wrangler secret put APPS_SCRIPT_SECRET
   wrangler secret put FINGERPRINT_HMAC_KEY   # Recommended 32+ byte random hex/base64 secret for cross-isolate HMAC consistency
   ```
3. **Confirm `worker/wrangler.toml` `[vars]`**:
   - `ENVIRONMENT = "production"`
   - `ALLOWED_TURNSTILE_HOSTNAMES = "hajjgatewaybd.com,www.hajjgatewaybd.com"`
   - `EXPECTED_TURNSTILE_ACTION = "hajj_enquiry_submit"`
4. **Create Cloudflare WAF Rate Limiting Rule** (Section 6).
5. **Apply Manual Google Sheets & Google Apps Script Updates** (Section 10).
6. **Deploy Pages & Worker**, then run post-deployment smoke tests (`POST` without Turnstile token -> `403`; controlled English & Bangla test enquiries -> `200`, verify row in Sheets and `wrangler tail` structured logs).

---

## 10. Manual Changes Required in Google Apps Script & Google Sheets

*(Google Apps Script lives outside this repository and was not modified.)*

### Google Sheets Columns
Append three columns to the right of your existing enquiry sheet header row:
- `Classification` (`NORMAL` | `SUSPICIOUS` | `SPAM`)
- `Spam Score` (integer)
- `Spam Reasons` (comma-separated reason codes)

### Google Apps Script (`doPost(e)`) Updates
1. Verify `e.parameter.token` matches your configured Apps Script secret and return HTTP error / non-`"success"` status if invalid (the Worker now enforces mandatory `APPS_SCRIPT_SECRET` and retries/DLQs auth failures).
2. Read the classification parameters:
   ```javascript
   var classification = (e.parameter.classification || "NORMAL").toString().trim();
   var spamScore = Number(e.parameter.spamScore || 0);
   var spamReasons = (e.parameter.spamReasons || "").toString().trim();
   ```
3. Append `[..., classification, spamScore, spamReasons]` when writing to Google Sheets.
4. Route email alerts based on `classification`:
   - `SPAM`: Record in Google Sheets only or route to a quarantined review label (do not send as a normal lead).
   - `SUSPICIOUS`: Flag subject `[SUSPICIOUS - REVIEW]` for human review.
   - `NORMAL`: Existing enquiry notification email.
5. Re-deploy the Google Apps Script Web App version after saving.
