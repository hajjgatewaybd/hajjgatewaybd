# Hajj Gateway Public Enquiry API – Security, Anti-Abuse & Spam Classification

This document describes the security architecture, spam classification engine, operational configuration, manual dashboard setup, and verification procedures for the Hajj Gateway enquiry pipeline (`hajj-contact-api`).

---

## 1. Updated Enquiry Processing Flow

1. **Public Form (`index.html`, `bn/index.html`, `js/script.js`)**:
   - Visitor completes the English or Bangla enquiry form and the Cloudflare Turnstile widget.
   - An off-screen, `aria-hidden="true"`, `tabindex="-1"`, `autocomplete="nope"` honeypot field (`contactExt`) remains empty for human visitors and assistive technologies.
   - `js/script.js` validates basic inputs client-side and sends a JSON `POST` request (including `contactExt` and `turnstileToken`) to `https://api.hajjgatewaybd.com/`.
2. **Cloudflare Edge (WAF Rate Limiting)**:
   - Cloudflare WAF Rate Limiting enforces distributed edge throttling specifically on `POST` requests to `api.hajjgatewaybd.com` (`/`, `/api/enquiry`, `/enquiry`) before the Worker executes.
3. **Cloudflare Worker Producer (`worker/src/index.js`)**:
   - Enforces strict route/method whitelisting, `Content-Type: application/json`, and 32 KB actual body byte limit.
   - Extracts trusted client IP solely from `CF-Connecting-IP` (never `X-Forwarded-For` in production).
   - Evaluates optional `RATE_LIMITER` binding (if configured) and per-isolate burst fallback.
   - Performs **fail-closed** Cloudflare Turnstile Siteverify verification (including hostname validation).
   - Inspects the honeypot field (`contactExt`) and rejects populated submissions generically without exposing the mechanism.
   - Validates all schema fields, types, and international-compatible phone digit counts (`6–15` digits).
   - Checks for exact rapid duplicate submissions (5-minute window including `packageInterest` and normalized `message`).
   - Runs the privacy-safe behavioural repetition check (30-minute hashed 3-word shingle window) and rule-based spam classifier (`worker/src/spamClassifier.js`).
   - Enqueues the sanitized enquiry together with `classification`, `spamScore`, `spamReasons`, and `classifierVersion` into `ENQUIRY_QUEUE`.
4. **Cloudflare Worker Queue Consumer (`worker/src/index.js` -> `queue()`)**:
   - Re-validates core fields and normalizes `classification`, `spamScore`, and `spamReasons` (defaulting safely if missing or malformed).
   - Applies CSV/spreadsheet formula-injection sanitization to all string values.
   - Forwards the `application/x-www-form-urlencoded` payload (including backward-compatible classification fields) to Google Apps Script.
5. **Google Apps Script & Google Sheets**:
   - Records the enquiry in Google Sheets and triggers email notifications (requiring the manual Apps Script/Sheets updates in Section 10 below to display and route classification columns).

---

## 2. Spam Classification Rules & Scoring Thresholds

Implemented in `worker/src/spamClassifier.js` (`SPAM_CLASSIFIER_VERSION = "1.0.0"`), with all thresholds and weights centralized in `DEFAULT_SPAM_CONFIG`. Classification is **100% server-side**; any client-supplied `classification`, `spamScore`, or `spamReasons` fields are ignored.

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
| `EXTERNAL_PROMOTIONAL_URL` | `+2` | External URL (excluding trusted Hajj/map domains) containing promotional/registration paths or query params (`/register`, `/listing`, `/directory`, `/claim`, `ref=`, `utm_`), URL shorteners (`bit.ly`, `tinyurl.com`, etc.), or accompanied by promotional/vendor-pitch context or multiple untrusted links without pilgrimage intent. |
| `UNRELATED_PROMOTIONAL_CONTEXT` | `+3` | Positive evidence of B2B/vendor pitch or promotional phrasing without genuine pilgrim enquiry intent (or explicit agency/website pitch even if the word `"Hajj"` is inserted). Empty or short normal messages lacking a specific keyword are **never** penalized. |
| `ARTIFICIAL_PHONE` | `+1` | Weak indicator for repeated identical digits (`0000000000`), very low digit entropy (`<= 2` unique digits across 8+ digits), 7+ sequential digits (`1234567`), or `55501xx` dummy ranges. Valid international numbers are not penalized. |
| `REPEATED_MESSAGE_CONTENT` | `+2` | Normalized message (`>= 25` chars) matches or has `>= 0.75` 3-word shingle Jaccard similarity with a recent submission from a different contact hash within 30 minutes. |
| `COMMERCIAL_SENDER_PATTERN` | `+1` | Weak indicator for disposable email domains (`mailinator.com`, etc.) or commercial outreach local-part prefixes (`seo@`, `marketing@`, `outreach@`, `directory@`, `listings@`, `noreply@`). |

### False-Positive Safeguards

Submissions are **never** classified as `SUSPICIOUS` or `SPAM` solely because:
- The sender is outside Bangladesh or uses an international phone number / foreign email domain.
- `packageInterest` is `none` (`Undecided / Custom Request`) or `heardAbout` is `Other`.
- The message is written in Bangla or another non-English language.
- The message includes an ordinary URL alongside genuine pilgrimage context.
- The message omits a specific keyword such as `"Hajj"`.

---

## 3. Classification Handling in Queue & Downstream Integration

- **`SUSPICIOUS` and `SPAM` submissions are not silently discarded** at the classifier stage. Original sanitized enquiry content is preserved so false-positive investigations remain possible.
- **Queue Producer** attaches:
  - `classification`: `"NORMAL"` | `"SUSPICIOUS"` | `"SPAM"`
  - `spamScore`: integer score (`>= 0`)
  - `spamReasons`: array of string reason codes
  - `classifierVersion`: `"1.0.0"`
- **Queue Consumer** validates core fields (`name`, `phone`, `email`, `enquiryId`), safely normalizes missing/malformed classification fields (`NORMAL` / `0` / `""`), sanitizes against formula injection, and appends three backward-compatible form parameters to the Google Apps Script request:
  - `classification`
  - `spamScore`
  - `spamReasons` (comma-separated string)

---

## 4. Cloudflare Turnstile Configuration & Fail-Closed Behaviour

- `ENVIRONMENT` defaults to `"production"` in `worker/wrangler.toml`.
- `ALLOWED_TURNSTILE_HOSTNAMES` defaults to `"hajjgatewaybd.com,www.hajjgatewaybd.com"`.
- **Fail-Closed Rule**:
  - If `env.TURNSTILE_SECRET_KEY` is missing or empty, production and staging requests **always fail closed** with HTTP `503` and log `turnstile_config_missing` (without exposing secret names/values to callers).
  - Local bypass is possible **only** when both `ENVIRONMENT = "development"` AND `ALLOW_DEV_TURNSTILE_BYPASS = "true"` are explicitly set (e.g., in local `.dev.vars`, never committed or deployed to production). Even in local development, prefer Cloudflare's official test secret `1x0000000000000000000000000000000AA`.
- **Siteverify Response Validation**:
  - Uses a 5-second timeout (`AbortSignal.timeout(5000)`).
  - Network/timeout/HTTP 5xx Siteverify failures return HTTP `503` (`turnstile_service_error`).
  - Missing, malformed, invalid, expired, or reused tokens (`timeout-or-duplicate`) return HTTP `403` (`turnstile_failed`).
  - `outcome.hostname` is verified against `ALLOWED_TURNSTILE_HOSTNAMES` (`403` `turnstile_hostname_mismatch` if missing or mismatched).

---

## 5. Rate Limiting & Manual Cloudflare Dashboard Configuration

### Why Isolate Memory Alone Is Insufficient
The in-memory `Map` in `worker/src/index.js` only tracks requests within a single Cloudflare Worker isolate and resets whenever isolates restart or traffic routes across different edge PoPs. It is retained strictly as a **best-effort per-isolate burst fallback**.

### Primary Distributed Control: Cloudflare WAF Edge Rate Limiting Rule (Manual Setup Required)

Configure a WAF Rate Limiting Rule in the Cloudflare Dashboard (**Security → WAF → Rate limiting rules → Create rule**) on the `hajjgatewaybd.com` zone:

- **Rule Name**: `Protect Hajj Enquiry API POST`
- **Field / Expression**:
  ```text
  (http.host eq "api.hajjgatewaybd.com" and http.request.method eq "POST" and http.request.uri.path in {"/" "/api/enquiry" "/enquiry"})
  ```
- **Characteristic**: `IP` (uses Cloudflare's authoritative connecting IP; never relies on spoofable `X-Forwarded-For`).
- **Scope**: Scoped strictly to `POST` enquiry submissions on `api.hajjgatewaybd.com`. Static site `GET` traffic on `hajjgatewaybd.com` is unaffected.
- **Plan-Specific Threshold, Period & Action**:
  - **Cloudflare Free Plan** (10-second fixed period):
    - **Requests**: `3`
    - **Period**: `10 seconds`
    - **Action**: `Block` (or `Managed Challenge` if available on plan), **Duration**: `1 minute` (or plan minimum).
    - *Reasoning*: Stops automated bursts at the edge before Worker/Queue execution while remaining generous for human users behind shared Bangladesh mobile CGNAT or office NATs.
  - **Cloudflare Pro / Business / Enterprise Plan**:
    - **Requests**: `5`
    - **Period**: `10 minutes` (`600` seconds) — matches the baseline 5-per-10-minute policy.
    - **Action**: `Managed Challenge` (preferred over hard `Block` so legitimate multiple pilgrims sharing a corporate/CGNAT IP can pass a challenge).
- **Optional Worker Binding (`[[ratelimits]]`)**: `worker/src/index.js` also supports an optional `env.RATE_LIMITER` binding if provisioned in `worker/wrangler.toml`.

### Client IP Trustworthiness
`getTrustedClientIp()` reads **only** `CF-Connecting-IP` in production (never trusting client-supplied `X-Forwarded-For`).

---

## 6. Honeypot Implementation

- Added `<div class="hp-field-wrap" aria-hidden="true">` containing `<input type="text" id="form-contact-ext" name="contactExt" value="" tabindex="-1" autocomplete="nope">` to both `index.html` and `bn/index.html`.
- Styled in `css/style.css` using multi-layered hiding (off-screen positioning, `1px × 1px`, `overflow: hidden`, `opacity: 0`, `pointer-events: none`, `clip-path: inset(50%)`) combined with `aria-hidden="true"`, `tabindex="-1"`, and `autocomplete="nope"` to prevent browser autofill and screen-reader interference.
- `js/script.js` submits `contactExt` in the JSON payload.
- `worker/src/index.js` inspects `contactExt` server-side after Turnstile verification and rejects populated values with HTTP `400` and a generic error message (`"Submission could not be processed. Please verify your entries and try again."`), logging `honeypot_triggered` without exposing detection details or sending to `ENQUIRY_QUEUE`.

---

## 7. Privacy & Logging Considerations

- **Never logged**: `TURNSTILE_SECRET_KEY`, `APPS_SCRIPT_SECRET`, full `turnstileToken`, full `message`, full `email`, or full `phone`.
- **Logged**: Structured security events (`turnstile_config_missing`, `turnstile_failed`, `turnstile_service_error`, `turnstile_hostname_mismatch`, `rate_limited`, `honeypot_triggered`, `validation_failed`, `duplicate_submission`, `enquiry_queued`, `queue_processing`, `apps_script_success`, `apps_script_http_error`, `queue_poison_dropped`) with `enquiryId`, `classification`, `spamScore`, `spamReasons`, `country`, and `rayId`.
- **Behavioural tracking**: `recentMessageFingerprints` stores only SHA-256 hashes of normalized messages, 32-bit shingle hashes, and SHA-256 contact hashes in a bounded map (`250` max entries, `30`-minute TTL).

---

## 8. Testing Methodology & Results

Automated tests in `worker/tests/worker.test.mjs` were executed locally with Node.js v22 (`node --test --test-reporter=spec worker/tests/worker.test.mjs`), mocking `globalThis.fetch` for Turnstile Siteverify and Google Apps Script HTTP calls and using an in-memory `ENQUIRY_QUEUE` stub:

- **Legitimate Enquiry Tests (`A1–A7`)**: All 7 passed (`200 OK`, `classification: NORMAL`, `spamScore: 0`) covering BD local phone, overseas `+44` phone & foreign domain, `Undecided` package, `Other` referral, ordinary URL with pilgrimage context, Bangla enquiry, and long accessibility enquiry.
- **Spam Classification Tests (`B1–B7`)**: All 7 passed, including the **Tourist Sun** regression test case (`SPAM`, score `>= 6`), directory/catalog ads, SEO pitch mentioning Hajj agency, external registration URL pitch, repeated promotional submissions with modified contact info (`REPEATED_MESSAGE_CONTENT` triggered), artificial phone as weak indicator (`+1` only when solo; `SUSPICIOUS` at score `3–5` when combined), and multi-indicator `SPAM`.
- **Security & Queue Regression Tests (`C1–C15`)**: All 15 passed, verifying missing/invalid/expired/mismatched-hostname Turnstile rejections (`403`), fail-closed missing secret (`503`), Siteverify outage (`503`), honeypot rejection (`400`, no disclosure, not queued), exact duplicate (`409`) vs updated package allowed (`200`), rate-limit fallback + `RATE_LIMITER` binding (`429`) + `CF-Connecting-IP` enforcement, malformed JSON (`400`), invalid phone/integer/enum (`400`), oversized payload (`413`), invalid route/method (`404`/`405`), forged frontend classification ignored, legacy/malformed queue message graceful normalization + formula-injection sanitization, and queue retry / poison drop at attempt 5.
- **Not Executed Here**: Live Cloudflare Edge WAF deployment, live Google Apps Script sheet write, and live browser Turnstile solve on `hajjgatewaybd.com` (per constraint not to deploy or spam live production).

---

## 9. Deployment Prerequisites & Post-Deployment Verification

### Prerequisites
1. Verify Cloudflare Worker secrets on `hajj-contact-api`:
   - `wrangler secret put TURNSTILE_SECRET_KEY`
   - `wrangler secret put APPS_SCRIPT_SECRET`
2. Confirm `worker/wrangler.toml` `[vars]` has `ENVIRONMENT = "production"` and `ALLOWED_TURNSTILE_HOSTNAMES = "hajjgatewaybd.com,www.hajjgatewaybd.com"`.
3. Create the manual Cloudflare WAF Rate Limiting Rule (Section 5).
4. Apply the manual Google Sheets / Google Apps Script updates (Section 10).

### Post-Deployment Verification
1. Deploy updated Pages assets (`index.html`, `bn/index.html`, `css/style.css`, `js/script.js`) and Worker (`wrangler deploy` inside `worker/`).
2. Submit one controlled test enquiry on the English form and one on the Bangla form; verify HTTP `200`, `enquiryId` returned, Turnstile resets cleanly, and row appears in Google Sheets with `classification = NORMAL`, `spamScore = 0`.
3. Verify via `wrangler tail` that structured logs show `enquiry_queued` and `apps_script_success` without secrets or raw PII.
4. Test a `POST` with an empty `turnstileToken` via `curl` against `https://api.hajjgatewaybd.com/` and confirm HTTP `403`.

---

## 10. Remaining Manual Changes Required in Google Apps Script & Google Sheets

*(The Google Apps Script source is external to this repository and was not modified.)*

### Google Sheets Columns
Add three columns to the right of your existing enquiry sheet header row (exact order recommended):
- `Classification` (receives `NORMAL`, `SUSPICIOUS`, or `SPAM`)
- `Spam Score` (receives integer score)
- `Spam Reasons` (receives comma-separated reason codes)

### Google Apps Script (`doPost(e)`) Updates
In your existing Apps Script `doPost(e)` handler:
1. Read the new optional backward-compatible parameters:
   ```javascript
   var classification = (e.parameter.classification || "NORMAL").toString().trim();
   var spamScore = Number(e.parameter.spamScore || 0);
   var spamReasons = (e.parameter.spamReasons || "").toString().trim();
   ```
2. Append `[..., classification, spamScore, spamReasons]` when writing the row to Google Sheets.
3. Update the notification email logic so `SUSPICIOUS` and `SPAM` submissions are never presented as ordinary leads:
   ```javascript
   if (classification === "SPAM") {
     // Option A (Recommended): Record in Google Sheets only, or send to a separate review label/subject
     // e.g. subjectPrefix = "[SPAM - ISOLATED] "; or skip standard sales alert email
   } else if (classification === "SUSPICIOUS") {
     // Highlight subject for manual review
     // subject = "[SUSPICIOUS - REVIEW] New Hajj Inquiry (" + enquiryId + ")";
   } else {
     // Normal genuine enquiry email notification (existing behavior)
   }
   ```
4. Re-deploy the Google Apps Script Web App version after saving.
