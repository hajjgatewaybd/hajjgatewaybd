/**
 * Hajj Gateway - Contact & Pre-Registration API Worker
 * Cloudflare Worker with Admin Worker Service Binding & legacy Queue Consumer
 *
 * Security & Reliability Controls:
 * 1. Strict Endpoint & Method Whitelisting (rejects /wp-json/*, ?rest_route=*, etc. with 404/405)
 * 2. Content-Type & Payload Size Validation (max 32 KB, enforces actual body size)
 * 3. Trustworthy Client IP Extraction (CF-Connecting-IP only in production)
 * 4. Distributed Edge Rate Limiting (Cloudflare WAF Rule + optional RATE_LIMITER binding + per-isolate burst fallback)
 * 5. Fail-Closed Cloudflare Turnstile Verification (hostname + action validation & safe Siteverify error handling)
 * 6. Server-Side Honeypot Detection (silent isolation/rejection without mechanism disclosure)
 * 7. Comprehensive Server-Side Schema, Type & Phone Validation (international-friendly)
 * 8. Keyed HMAC-SHA256 Replay Prevention (recorded only after queue acceptance) & Privacy-Safe Behavioural Repetition
 * 9. Configurable Rule-Based Spam Classification (NORMAL / SUSPICIOUS / SPAM)
 * 10. Mandatory Admin Worker persistence through a private Service Binding
 * 11. Mandatory APPS_SCRIPT_SECRET, Full Queue Payload Re-Validation, Per-Message Batch Isolation & Recoverable DLQ
 * 12. Structured Privacy-Safe Security Logging (no secrets, tokens, or unnecessary PII)
 */

import {
  CLASSIFICATIONS,
  DEFAULT_SPAM_CONFIG,
  buildShingleHashes,
  classifyEnquiry,
  computeSetJaccard,
  normalizeMessageText
} from "./spamClassifier.js";

// Allowed origins for browser CORS
const ALLOWED_ORIGINS = [
  "https://hajjgatewaybd.com",
  "https://www.hajjgatewaybd.com",
  "http://localhost:3000"
];

const DEFAULT_ALLOWED_TURNSTILE_HOSTNAMES = [
  "hajjgatewaybd.com",
  "www.hajjgatewaybd.com"
];

const DEV_ALLOWED_TURNSTILE_HOSTNAMES = [
  "localhost",
  "127.0.0.1",
  "example.com"
];

const DEFAULT_EXPECTED_TURNSTILE_ACTION = "hajj_enquiry_submit";

const DEFAULT_APPS_SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbzXYHQPMm_MURizfGY7Xcfbe5EWFvBDsuJ8EK0IsmC96pjg0LHst-OdIixhi2C1dgZRXQ/exec";

const MAX_PAYLOAD_BYTES = 32 * 1024;
const TURNSTILE_TIMEOUT_MS = 5000;
const APPS_SCRIPT_TIMEOUT_MS = 10000;
const MAX_QUEUE_ATTEMPTS = 5;

// Valid values for schema validation
export const VALID_HAJJ_YEARS = ["2027", "2028", "2029", "Not Sure Yet"];
export const VALID_PACKAGES = [
  "none",
  "standard",
  "premium",
  "Undecided / Custom Request",
  "Standard Package",
  "Premium Package"
];
export const VALID_HEARD_ABOUT = [
  "Recommended by someone",
  "Facebook",
  "Google Search",
  "Website",
  "WhatsApp",
  "Other",
  ""
];

// Isolate-local fallback state (NOT distributed across Cloudflare isolates;
// distributed rate limiting is enforced at the Cloudflare WAF edge or via RATE_LIMITER binding)
const isolateRateLimitMap = new Map();
const recentSubmissionHashes = new Map();
const recentMessageFingerprints = new Map();

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_REQUESTS_PER_WINDOW = 5; // 5 submissions per 10 mins per IP (per-isolate fallback)
const REPLAY_WINDOW_MS = 5 * 60 * 1000; // 5 minutes exact-duplicate block
const MESSAGE_TRACKING_WINDOW_MS = 30 * 60 * 1000; // 30 minutes behavioural message similarity retention
const MAX_TRACKED_MESSAGES = 250;
const MAX_RATE_LIMIT_ENTRIES = 2000;
const MAX_REPLAY_ENTRIES = 2000;

// Ephemeral per-isolate HMAC key & shingle salt (lazy-initialized on first use; never hardcoded)
let ephemeralHmacKeyPromise = null;
let configuredHmacSecret = null;
let configuredHmacKeyPromise = null;
let ephemeralShingleSalt = null;

function getShingleSalt() {
  if (ephemeralShingleSalt === null) {
    ephemeralShingleSalt = crypto.getRandomValues(new Uint32Array(1))[0];
  }
  return ephemeralShingleSalt;
}

async function getHmacKey(env) {
  // Use the dedicated fingerprint secret when configured; otherwise use the
  // mandatory Turnstile secret as a stable cross-isolate key. The ephemeral
  // fallback remains available only for explicit local development bypasses.
  const configuredSecret =
    typeof env?.FINGERPRINT_HMAC_KEY === "string" ? env.FINGERPRINT_HMAC_KEY.trim() : "";
  const turnstileSecret =
    typeof env?.TURNSTILE_SECRET_KEY === "string" ? env.TURNSTILE_SECRET_KEY.trim() : "";
  const envSecret = configuredSecret || turnstileSecret;

  if (envSecret.length > 0) {
    if (configuredHmacSecret !== envSecret || !configuredHmacKeyPromise) {
      configuredHmacSecret = envSecret;
      const keyBytes = new TextEncoder().encode(envSecret);
      configuredHmacKeyPromise = crypto.subtle.importKey(
        "raw",
        keyBytes,
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
      );
    }
    return configuredHmacKeyPromise;
  }

  if (!ephemeralHmacKeyPromise) {
    const randomBytes = crypto.getRandomValues(new Uint8Array(32));
    ephemeralHmacKeyPromise = crypto.subtle.importKey(
      "raw",
      randomBytes,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
  }
  return ephemeralHmacKeyPromise;
}

/**
 * Compute keyed HMAC-SHA256 hex digest for privacy-safe replay and similarity fingerprints.
 */
async function hmacSha256Hex(env, input) {
  const key = await getHmacKey(env);
  const msgBytes = new TextEncoder().encode(input);
  const sig = await crypto.subtle.sign("HMAC", key, msgBytes);
  const bytes = new Uint8Array(sig);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Reset in-memory caches (intended for automated unit/integration testing).
 */
export function resetMemoryStateForTests() {
  isolateRateLimitMap.clear();
  recentSubmissionHashes.clear();
  recentMessageFingerprints.clear();
}

/**
 * Clean up stale entries from bounded in-memory maps.
 */
function cleanupMemoryCache() {
  const now = Date.now();

  for (const [ip, data] of isolateRateLimitMap.entries()) {
    if (now - data.startTime > RATE_LIMIT_WINDOW_MS) {
      isolateRateLimitMap.delete(ip);
    }
  }
  while (isolateRateLimitMap.size > MAX_RATE_LIMIT_ENTRIES) {
    const oldestKey = isolateRateLimitMap.keys().next().value;
    isolateRateLimitMap.delete(oldestKey);
  }

  for (const [hash, timestamp] of recentSubmissionHashes.entries()) {
    if (now - timestamp > REPLAY_WINDOW_MS) {
      recentSubmissionHashes.delete(hash);
    }
  }
  while (recentSubmissionHashes.size > MAX_REPLAY_ENTRIES) {
    const oldestKey = recentSubmissionHashes.keys().next().value;
    recentSubmissionHashes.delete(oldestKey);
  }

  for (const [key, entry] of recentMessageFingerprints.entries()) {
    if (now - entry.timestamp > MESSAGE_TRACKING_WINDOW_MS) {
      recentMessageFingerprints.delete(key);
    }
  }
  while (recentMessageFingerprints.size > MAX_TRACKED_MESSAGES) {
    const oldestKey = recentMessageFingerprints.keys().next().value;
    recentMessageFingerprints.delete(oldestKey);
  }
}

/**
 * Resolve trustworthy client IP.
 * In production, trust ONLY Cloudflare's CF-Connecting-IP header (never spoofable X-Forwarded-For).
 */
export function getTrustedClientIp(request, environment = "production") {
  const cfConnectingIp = request.headers.get("CF-Connecting-IP");
  if (cfConnectingIp && cfConnectingIp.trim().length > 0) {
    return cfConnectingIp.trim();
  }
  if (environment === "development") {
    return "dev-local";
  }
  return "unknown";
}

/**
 * Check optional Cloudflare Rate Limiting binding + per-isolate burst fallback.
 */
async function checkRateLimit(env, clientIp) {
  cleanupMemoryCache();

  // 1. Optional Cloudflare Workers Rate Limiting binding (distributed/PoP-level)
  if (env?.RATE_LIMITER && typeof env.RATE_LIMITER.limit === "function" && clientIp !== "unknown") {
    try {
      const outcome = await env.RATE_LIMITER.limit({ key: clientIp });
      if (outcome && outcome.success === false) {
        return { limited: true, source: "cloudflare_binding" };
      }
    } catch (err) {
      console.warn("Security Notice: RATE_LIMITER binding error, continuing with fallback", {
        error: err?.message || String(err)
      });
    }
  }

  // 2. Best-effort per-isolate burst fallback (does not replace Cloudflare WAF edge rule)
  if (!clientIp || clientIp === "unknown") {
    return { limited: false, source: "none" };
  }

  const now = Date.now();
  const entry = isolateRateLimitMap.get(clientIp);

  if (!entry || now - entry.startTime > RATE_LIMIT_WINDOW_MS) {
    isolateRateLimitMap.set(clientIp, { count: 1, startTime: now });
    return { limited: false, source: "isolate_fallback" };
  }

  entry.count += 1;
  if (entry.count > MAX_REQUESTS_PER_WINDOW) {
    return { limited: true, source: "isolate_fallback" };
  }

  return { limited: false, source: "isolate_fallback" };
}

/**
 * Read-only check for exact rapid duplicate/replayed submissions (5-minute window).
 */
function hasRecentReplay(hash) {
  cleanupMemoryCache();
  const now = Date.now();
  const lastSeen = recentSubmissionHashes.get(hash);
  return Boolean(lastSeen && now - lastSeen < REPLAY_WINDOW_MS);
}

/**
 * Record replay fingerprint ONLY after Admin Worker confirms D1 acceptance so failed RPC
 * calls do not lock out legitimate user retries.
 */
function recordReplaySubmission(hash) {
  cleanupMemoryCache();
  recentSubmissionHashes.set(hash, Date.now());
}

/**
 * Spreadsheet / CSV Formula Injection Defense.
 * Prepends single quote if string starts with dangerous characters: =, +, -, @, \t, \r, \n
 */
export function sanitizeFormulaInjection(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";

  if (/^[=+\-@\t\r\n]/.test(trimmed)) {
    return "'" + trimmed;
  }
  return trimmed;
}

/**
 * Sanitize general string, removing control characters and applying formula defense.
 */
export function sanitizeString(value, maxLength = 255) {
  if (typeof value !== "string") return "";
  const cleaned = value.replace(/[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]/g, "").trim();
  const truncated = cleaned.slice(0, maxLength);
  return sanitizeFormulaInjection(truncated);
}

/**
 * Normalize user-submitted text for application storage and internal RPC.
 * Formula-injection escaping belongs at spreadsheet/CSV export boundaries;
 * applying it here would corrupt legitimate values such as +880 phone numbers.
 */
export function sanitizeInputString(value, maxLength = 255) {
  if (typeof value !== "string") return "";
  return value.replace(/[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]/g, "").trim().slice(0, maxLength);
}
/**
 * Validate email format.
 */
export function isValidEmail(email) {
  if (typeof email !== "string") return false;
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 100) return false;
  const emailRegex =
    /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
  return emailRegex.test(trimmed);
}

/**
 * Validate phone number format (supports Bangladesh and international formats).
 * Requires sensible formatting AND 6-15 numeric digits so punctuation-only strings fail.
 */
export function isValidPhone(phone) {
  if (typeof phone !== "string") return false;
  const trimmed = phone.trim();
  if (trimmed.length < 6 || trimmed.length > 25) return false;

  const phoneRegex = /^[+]?[0-9\s\-().]{6,25}$/;
  if (!phoneRegex.test(trimmed)) return false;

  if (/[\-.()]{3,}/.test(trimmed)) return false;

  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 6 && digits.length <= 15;
}
export function isValidPhone(phone) {
  if (typeof phone !== "string") return false;
  const trimmed = phone.trim();
  if (trimmed.length < 6 || trimmed.length > 25) return false;

  const phoneRegex = /^[+]?[0-9\s\-().]{6,25}$/;
  if (!phoneRegex.test(trimmed)) return false;

  if (/[\-.()]{3,}/.test(trimmed)) return false;

  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 6 && digits.length <= 15;
}

/**
 * Return non-identifying phone metadata for enquiry pipeline diagnostics.
 * Never include the submitted value or any substring of it in logs.
 */
export function summarizePhoneForDiagnostics(value) {
  const isString = typeof value === "string";
  const candidate = isString ? value.trim() : "";
  const digitCount = candidate.replace(/\\D/g, "").length;
  return {
    receivedType: typeof value,
    receivedLength: isString ? value.length : null,
    cleanedLength: candidate.length,
    digitCount,
    startsWithPlus: candidate.startsWith("+"),
    allowedCharacterSet: /^[+]?[0-9\\s\\-().]{6,25}$/.test(candidate),
    repeatedPunctuation: /[\\-.()]{3,}/.test(candidate),
    digitCountValid: digitCount >= 6 && digitCount <= 15
  };
}
/**
 * Parse allowed Turnstile hostnames from env config or defaults.
 */
function getAllowedTurnstileHostnames(env, environment) {
  const configured =
    typeof env?.ALLOWED_TURNSTILE_HOSTNAMES === "string" &&
    env.ALLOWED_TURNSTILE_HOSTNAMES.trim().length > 0
      ? env.ALLOWED_TURNSTILE_HOSTNAMES.split(",")
          .map((h) => h.trim().toLowerCase())
          .filter(Boolean)
      : DEFAULT_ALLOWED_TURNSTILE_HOSTNAMES;

  if (environment === "development") {
    return Array.from(new Set([...configured, ...DEV_ALLOWED_TURNSTILE_HOSTNAMES]));
  }
  return configured;
}

/**
 * Verify Cloudflare Turnstile token server-side with fail-closed production enforcement,
 * hostname validation, and action validation.
 */
export async function verifyTurnstileToken(env, token, remoteIp) {
  const environment = String(env?.ENVIRONMENT || "production").trim().toLowerCase();
  const isExplicitDevBypass =
    environment === "development" && env?.ALLOW_DEV_TURNSTILE_BYPASS === "true";
  const secretKey = env?.TURNSTILE_SECRET_KEY;

  if (!secretKey || typeof secretKey !== "string" || secretKey.trim().length === 0) {
    if (isExplicitDevBypass) {
      console.warn(
        "Security Notice: Turnstile verification bypassed via explicit development configuration."
      );
      return { success: true, devBypass: true };
    }

    return {
      success: false,
      configError: true,
      error: "Turnstile verification is not configured"
    };
  }

  if (!token || typeof token !== "string" || token.trim().length === 0 || token.length > 2048) {
    return {
      success: false,
      error: "Missing or malformed Turnstile verification token"
    };
  }

  try {
    const formData = new FormData();
    formData.append("secret", secretKey.trim());
    formData.append("response", token.trim());
    if (remoteIp && remoteIp !== "unknown" && remoteIp !== "dev-local") {
      formData.append("remoteip", remoteIp);
    }

    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: formData,
      signal: AbortSignal.timeout(TURNSTILE_TIMEOUT_MS)
    });

    if (!response.ok) {
      return {
        success: false,
        serviceError: true,
        status: response.status,
        error: "Turnstile verification service unavailable"
      };
    }

    let outcome;
    try {
      outcome = await response.json();
    } catch {
      return {
        success: false,
        serviceError: true,
        error: "Turnstile verification returned malformed response"
      };
    }

    if (!outcome || outcome.success !== true) {
      return {
        success: false,
        "error-codes": outcome?.["error-codes"] || [],
        error: "Turnstile token rejected"
      };
    }

    // Verify hostname returned by Siteverify
    const allowedHostnames = getAllowedTurnstileHostnames(env, environment);
    const receivedHostname =
      typeof outcome.hostname === "string" ? outcome.hostname.trim().toLowerCase() : "";

    if (!receivedHostname || !allowedHostnames.includes(receivedHostname)) {
      return {
        success: false,
        hostnameMismatch: true,
        receivedHostname: receivedHostname || "missing",
        error: "Turnstile hostname verification failed"
      };
    }

    // Enforce expected Turnstile widget action
    const expectedAction =
      typeof env?.EXPECTED_TURNSTILE_ACTION === "string" &&
      env.EXPECTED_TURNSTILE_ACTION.trim().length > 0
        ? env.EXPECTED_TURNSTILE_ACTION.trim()
        : DEFAULT_EXPECTED_TURNSTILE_ACTION;

    const receivedAction =
      typeof outcome.action === "string" ? outcome.action.trim() : "";

    if (!receivedAction || receivedAction !== expectedAction) {
      return {
        success: false,
        actionMismatch: true,
        receivedAction: receivedAction || "missing",
        expectedAction,
        error: "Turnstile action verification failed"
      };
    }

    return {
      success: true,
      hostname: receivedHostname,
      action: receivedAction
    };
  } catch (err) {
    return {
      success: false,
      serviceError: true,
      error:
        err?.name === "TimeoutError"
          ? "Turnstile verification timeout"
          : "Turnstile verification network error"
    };
  }
}

/**
 * Compute keyed exact-replay fingerprint including packageInterest and normalized message,
 * so pilgrims updating their package choice or message are not blocked as duplicates.
 */
async function computeSubmissionHash(env, data) {
  const normalizedMsg = normalizeMessageText(data.message || "");
  const normalized = [
    (data.name || "").trim().toLowerCase(),
    (data.phone || "").trim(),
    (data.email || "").trim().toLowerCase(),
    (data.hajjYear || "").trim(),
    (data.packageInterest || "").trim().toLowerCase(),
    String(data.numPilgrims || 1),
    normalizedMsg
  ].join("|");
  return hmacSha256Hex(env, `replay:${normalized}`);
}

/**
 * Compute keyed message & contact fingerprints for behavioural repetition checks
 * (stores only keyed HMAC digests and salted 32-bit shingle hashes — zero raw PII/text).
 */
async function prepareMessageFingerprint(env, data) {
  const normalizedMsg = normalizeMessageText(data.message || "");
  if (normalizedMsg.length < DEFAULT_SPAM_CONFIG.minMessageLengthForSimilarity) {
    return null;
  }

  const msgHash = await hmacSha256Hex(env, `msg:${normalizedMsg}`);
  const contactHash = await hmacSha256Hex(
    env,
    `contact:${(data.email || "").trim().toLowerCase()}|${(data.phone || "").trim()}`
  );
  const shingles = buildShingleHashes(normalizedMsg, getShingleSalt());

  cleanupMemoryCache();
  let isRepeated = false;
  for (const entry of recentMessageFingerprints.values()) {
    const exactMatch = entry.msgHash === msgHash;
    const highSimilarity =
      !exactMatch &&
      computeSetJaccard(shingles, entry.shingles) >= DEFAULT_SPAM_CONFIG.similarityThreshold;

    if ((exactMatch || highSimilarity) && entry.contactHash !== contactHash) {
      isRepeated = true;
      break;
    }
  }

  return {
    isRepeated,
    record() {
      cleanupMemoryCache();
      recentMessageFingerprints.set(`${msgHash}:${contactHash}:${Date.now()}`, {
        msgHash,
        contactHash,
        shingles,
        timestamp: Date.now()
      });
    }
  };
}

/**
 * Validate complete queue consumer payload before forwarding to Google Apps Script.
 */
export function validateQueuePayload(data) {
  const errors = [];

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { valid: false, errors: ["Payload must be a plain object"] };
  }

  if (
    typeof data.enquiryId !== "string" ||
    data.enquiryId.trim().length < 5 ||
    data.enquiryId.trim().length > 50
  ) {
    errors.push("Invalid enquiryId");
  }

  if (
    typeof data.name !== "string" ||
    data.name.trim().length < 2 ||
    data.name.trim().length > 100
  ) {
    errors.push("Invalid name");
  }

  if (!isValidPhone(data.phone)) {
    errors.push("Invalid phone");
  }

  if (!isValidEmail(data.email)) {
    errors.push("Invalid email");
  }

  if (typeof data.hajjYear !== "string" || !VALID_HAJJ_YEARS.includes(data.hajjYear.trim())) {
    errors.push("Invalid hajjYear");
  }

  if (
    typeof data.packageInterest !== "string" ||
    !VALID_PACKAGES.includes(data.packageInterest.trim())
  ) {
    errors.push("Invalid packageInterest");
  }

  const parsedPilgrims =
    typeof data.numPilgrims === "number"
      ? data.numPilgrims
      : typeof data.numPilgrims === "string" && /^\d+$/.test(data.numPilgrims.trim())
      ? Number(data.numPilgrims.trim())
      : NaN;

  if (!Number.isInteger(parsedPilgrims) || parsedPilgrims < 1 || parsedPilgrims > 50) {
    errors.push("Invalid numPilgrims");
  }

  if (
    data.heardAbout !== undefined &&
    data.heardAbout !== null &&
    (typeof data.heardAbout !== "string" ||
      data.heardAbout.trim().length > 50 ||
      !VALID_HEARD_ABOUT.includes(data.heardAbout.trim()))
  ) {
    errors.push("Invalid heardAbout");
  }

  if (
    data.referrerName !== undefined &&
    data.referrerName !== null &&
    (typeof data.referrerName !== "string" || data.referrerName.trim().length > 100)
  ) {
    errors.push("Invalid referrerName");
  }

  if (
    data.message !== undefined &&
    data.message !== null &&
    (typeof data.message !== "string" || data.message.trim().length > 2000)
  ) {
    errors.push("Invalid message length or type");
  }

  const validClassifications = Object.values(CLASSIFICATIONS);
  if (
    typeof data.classification !== "string" ||
    !validClassifications.includes(data.classification.trim().toUpperCase())
  ) {
    errors.push("Invalid or missing classification");
  }

  if (
    typeof data.spamScore !== "number" ||
    !Number.isInteger(data.spamScore) ||
    data.spamScore < 0
  ) {
    errors.push("Invalid or missing spamScore");
  }

  if (
    !Array.isArray(data.spamReasons) ||
    data.spamReasons.length > 20 ||
    data.spamReasons.some((r) => typeof r !== "string" || r.trim().length === 0 || r.length > 64)
  ) {
    errors.push("Invalid or missing spamReasons");
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    normalized: {
      enquiryId: data.enquiryId.trim(),
      name: sanitizeString(data.name, 100),
      phone: sanitizeString(data.phone, 25),
      email: sanitizeString(data.email, 100),
      hajjYear: data.hajjYear.trim(),
      packageInterest: data.packageInterest.trim(),
      numPilgrims: parsedPilgrims,
      heardAbout: sanitizeString(data.heardAbout || "", 50),
      referrerName: sanitizeString(data.referrerName || "", 100),
      message: sanitizeString(data.message || "", 2000),
      source: sanitizeString(String(data.source || "Website Form"), 50),
      classification: data.classification.trim().toUpperCase(),
      spamScore: data.spamScore,
      spamReasons: data.spamReasons.map((r) => sanitizeString(r, 50)).join(",")
    }
  };
}

/**
 * Send failed or invalid queue message to explicit Dead-Letter Queue (ENQUIRY_DLQ) if bound.
 * Returns true if safely persisted to DLQ and acknowledged, false if caller should fall back to retry().
 */
async function routeMessageToDeadLetterQueue(env, message, failureReason, details = []) {
  const enquiryId =
    message?.body && typeof message.body.enquiryId === "string"
      ? message.body.enquiryId
      : "unknown";

  if (env?.ENQUIRY_DLQ && typeof env.ENQUIRY_DLQ.send === "function") {
    try {
      await env.ENQUIRY_DLQ.send({
        deadLetteredAt: new Date().toISOString(),
        messageId: message?.id || "unknown",
        attempts: message?.attempts || 1,
        failureReason,
        details,
        enquiryId,
        payload: message?.body
      });

      console.error("Message routed to Dead-Letter Queue", {
        event: "queue_dead_lettered",
        messageId: message?.id,
        enquiryId,
        attempts: message?.attempts || 1,
        failureReason
      });

      message.ack();
      return true;
    } catch (dlqErr) {
      console.error("Dead-Letter Queue send failed; retaining message via retry", {
        event: "dlq_send_failed",
        messageId: message?.id,
        enquiryId,
        error: dlqErr?.message || String(dlqErr)
      });
      return false;
    }
  }

  return false;
}

/**
 * Per-message retry or dead-letter routing so one failing message never aborts the batch
 * and messages are never silently acknowledged and dropped.
 */
async function handleQueueMessageFailure(env, message, failureReason, errorMessage) {
  const attempts = Number(message?.attempts) || 1;
  const enquiryId =
    message?.body && typeof message.body.enquiryId === "string"
      ? message.body.enquiryId
      : "unknown";

  if (attempts >= MAX_QUEUE_ATTEMPTS) {
    const deadLettered = await routeMessageToDeadLetterQueue(env, message, failureReason, [
      errorMessage
    ]);
    if (!deadLettered) {
      // Rely on Cloudflare Queue consumer `dead_letter_queue` / max_retries when ENQUIRY_DLQ is unbound
      console.error("Max attempts reached; deferring to Cloudflare Queue dead_letter_queue via retry", {
        event: "queue_max_attempts_retry_dlq",
        messageId: message?.id,
        enquiryId,
        attempts,
        failureReason
      });
      if (typeof message?.retry === "function") {
        message.retry();
      }
    }
    return;
  }

  const delaySeconds = Math.min(300, 15 * Math.pow(2, Math.max(0, attempts - 1)));
  console.warn("Scheduling queue message retry", {
    event: "queue_message_retry",
    messageId: message?.id,
    enquiryId,
    attempt: attempts,
    delaySeconds,
    failureReason
  });

  if (typeof message?.retry === "function") {
    message.retry({ delaySeconds });
  }
}

function jsonResponse(body, status, corsHeaders, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      ...extraHeaders,
      "Content-Type": "application/json"
    }
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const environment = String(env?.ENVIRONMENT || "production").trim().toLowerCase();
    const clientIp = getTrustedClientIp(request, environment);
    const country = request.headers.get("CF-IPCountry") || "unknown";
    const rayId = request.headers.get("CF-Ray") || "unknown";

    // Set CORS headers
    const isAllowedOrigin = origin && ALLOWED_ORIGINS.includes(origin);
    const corsHeaders = {
      "Access-Control-Allow-Origin": isAllowedOrigin ? origin : "https://hajjgatewaybd.com",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Requested-With",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY"
    };

    // ==============================================================
    // 1. Handle browser preflight (OPTIONS)
    // ==============================================================
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    // ==============================================================
    // 2. Strict Endpoint & Route Whitelisting
    // ==============================================================
    const allowedPaths = ["/", "/api/enquiry", "/enquiry"];
    const isAllowedPath = allowedPaths.includes(url.pathname);
    const hasSuspiciousParams =
      url.searchParams.has("rest_route") ||
      url.pathname.includes("wp-json") ||
      url.pathname.includes("xmlrpc");

    if (!isAllowedPath || hasSuspiciousParams) {
      console.warn("Security Alert: Blocked invalid path/probe access", {
        event: "invalid_path_probe",
        path: url.pathname,
        method: request.method,
        country,
        rayId
      });

      return jsonResponse({ success: false, error: "Endpoint not found" }, 404, corsHeaders);
    }

    // ==============================================================
    // 3. Method Validation (Only POST allowed)
    // ==============================================================
    if (request.method !== "POST") {
      return jsonResponse({ success: false, error: "Method Not Allowed" }, 405, corsHeaders);
    }

    // ==============================================================
    // 4. Content-Type & Payload Size Validation
    // ==============================================================
    const contentType = request.headers.get("Content-Type") || "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return jsonResponse(
        { success: false, error: "Content-Type must be application/json" },
        415,
        corsHeaders
      );
    }

    const contentLengthHeader = parseInt(request.headers.get("Content-Length") || "0", 10);
    if (Number.isFinite(contentLengthHeader) && contentLengthHeader > MAX_PAYLOAD_BYTES) {
      return jsonResponse({ success: false, error: "Payload too large" }, 413, corsHeaders);
    }

    let rawText;
    try {
      rawText = await request.text();
    } catch {
      return jsonResponse({ success: false, error: "Unable to read request body" }, 400, corsHeaders);
    }

    if (new TextEncoder().encode(rawText).byteLength > MAX_PAYLOAD_BYTES) {
      return jsonResponse({ success: false, error: "Payload too large" }, 413, corsHeaders);
    }

    // ==============================================================
    // 5. Rate Limiting Check (Edge Binding + Isolate Burst Fallback)
    // ==============================================================
    const rateLimitResult = await checkRateLimit(env, clientIp);
    if (rateLimitResult.limited) {
      console.warn("Security Alert: Rate limit exceeded", {
        event: "rate_limited",
        source: rateLimitResult.source,
        country,
        rayId
      });

      return jsonResponse(
        {
          success: false,
          error: "Too many requests. Please wait a few minutes before submitting again."
        },
        429,
        corsHeaders,
        { "Retry-After": "600" }
      );
    }

    // ==============================================================
    // 6. JSON Parsing
    // ==============================================================
    let rawBody;
    try {
      rawBody = JSON.parse(rawText);
    } catch {
      console.warn("Security Alert: Malformed JSON payload received", {
        event: "malformed_json",
        country,
        rayId
      });

      return jsonResponse({ success: false, error: "Invalid JSON format" }, 400, corsHeaders);
    }

    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return jsonResponse(
        { success: false, error: "Request body must be a valid JSON object" },
        400,
        corsHeaders
      );
    }

    // ==============================================================
    // 7. Fail-Closed Cloudflare Turnstile Verification (Secret + Hostname + Action)
    // ==============================================================
    const turnstileToken = rawBody.turnstileToken || rawBody["cf-turnstile-response"] || "";
    const turnstileResult = await verifyTurnstileToken(env, turnstileToken, clientIp);

    if (!turnstileResult.success) {
      if (turnstileResult.configError) {
        console.error("Security Alert: Turnstile secret missing in non-dev environment", {
          event: "turnstile_config_missing",
          environment,
          country,
          rayId
        });

        return jsonResponse(
          {
            success: false,
            error: "Security verification service is temporarily unavailable. Please try again later."
          },
          503,
          corsHeaders
        );
      }

      if (turnstileResult.serviceError) {
        console.error("Security Alert: Turnstile Siteverify service unavailable", {
          event: "turnstile_service_error",
          status: turnstileResult.status || null,
          reason: turnstileResult.error,
          country,
          rayId
        });

        return jsonResponse(
          {
            success: false,
            error: "Security verification service is temporarily unavailable. Please try again shortly."
          },
          503,
          corsHeaders
        );
      }

      if (turnstileResult.hostnameMismatch) {
        console.warn("Security Alert: Turnstile hostname mismatch", {
          event: "turnstile_hostname_mismatch",
          receivedHostname: turnstileResult.receivedHostname,
          country,
          rayId
        });

        return jsonResponse(
          {
            success: false,
            error: "Security verification failed for this domain. Please refresh and try again."
          },
          403,
          corsHeaders
        );
      }

      if (turnstileResult.actionMismatch) {
        console.warn("Security Alert: Turnstile action mismatch", {
          event: "turnstile_action_mismatch",
          receivedAction: turnstileResult.receivedAction,
          expectedAction: turnstileResult.expectedAction,
          country,
          rayId
        });

        return jsonResponse(
          {
            success: false,
            error: "Security verification action mismatch. Please refresh and try again."
          },
          403,
          corsHeaders
        );
      }

      console.warn("Security Alert: Turnstile verification failed", {
        event: "turnstile_failed",
        errorCodes: turnstileResult["error-codes"] || [],
        country,
        rayId
      });

      return jsonResponse(
        {
          success: false,
          error: "Security verification failed. Please refresh and try again."
        },
        403,
        corsHeaders
      );
    }

    // ==============================================================
    // 8. Honeypot Inspection (Server-Side Authoritative)
    // ==============================================================
    const rawHoneypot = rawBody.contactExt;
    const isHoneypotPopulated =
      (typeof rawHoneypot === "string" && rawHoneypot.trim().length > 0) ||
      (rawHoneypot !== undefined && rawHoneypot !== null && typeof rawHoneypot !== "string");

    if (isHoneypotPopulated) {
      console.warn("Security Alert: Automated submission rejected by honeypot", {
        event: "honeypot_triggered",
        valueLength: typeof rawHoneypot === "string" ? rawHoneypot.trim().length : -1,
        country,
        rayId
      });

      return jsonResponse(
        {
          success: false,
          error: "Submission could not be processed. Please verify your entries and try again."
        },
        400,
        corsHeaders
      );
    }

    // ==============================================================
    // 9. Comprehensive Server-Side Schema & Field Validation
    // ==============================================================
    const rawName = rawBody.name;
    const rawPhone = rawBody.phone;
    console.info("Enquiry phone pipeline diagnostic", {
      event: "enquiry_phone_diagnostic",
      stage: "public_worker_request_body",
      rayId,
      phone: summarizePhoneForDiagnostics(rawPhone)
    });
    const rawEmail = rawBody.email;
    const rawHajjYear = rawBody.hajjYear;
    const rawPackage = rawBody.packageInterest;
    const rawNumPilgrims = rawBody.numPilgrims;
    const rawHeardAbout = rawBody.heardAbout;
    const rawReferrer = rawBody.referrerName;
    const rawMessage = rawBody.message;

    const validationErrors = [];

    if (typeof rawName !== "string" || rawName.trim().length < 2 || rawName.trim().length > 100) {
      validationErrors.push("Name must be between 2 and 100 characters");
    }

    if (!isValidPhone(rawPhone)) {
      validationErrors.push("A valid phone number is required (6-15 digits)");
    }

    if (!isValidEmail(rawEmail)) {
      validationErrors.push("A valid email address is required");
    }

    if (typeof rawHajjYear !== "string" || !VALID_HAJJ_YEARS.includes(rawHajjYear.trim())) {
      validationErrors.push("Target Hajj year must be one of: 2027, 2028, 2029, Not Sure Yet");
    }

    if (typeof rawPackage !== "string" || !VALID_PACKAGES.includes(rawPackage.trim())) {
      validationErrors.push("Please select a valid package option");
    }

    const parsedPilgrims =
      typeof rawNumPilgrims === "number"
        ? rawNumPilgrims
        : typeof rawNumPilgrims === "string" && /^\d+$/.test(rawNumPilgrims.trim())
        ? Number(rawNumPilgrims.trim())
        : NaN;

    if (!Number.isInteger(parsedPilgrims) || parsedPilgrims < 1 || parsedPilgrims > 50) {
      validationErrors.push("Number of pilgrims must be an integer between 1 and 50");
    }

    if (
      rawHeardAbout !== undefined &&
      rawHeardAbout !== null &&
      (typeof rawHeardAbout !== "string" ||
        rawHeardAbout.trim().length > 50 ||
        !VALID_HEARD_ABOUT.includes(rawHeardAbout.trim()))
    ) {
      validationErrors.push("Invalid 'Heard about' option");
    }

    if (
      rawReferrer !== undefined &&
      rawReferrer !== null &&
      (typeof rawReferrer !== "string" || rawReferrer.trim().length > 100)
    ) {
      validationErrors.push("Referrer name must not exceed 100 characters");
    }

    if (
      rawMessage !== undefined &&
      rawMessage !== null &&
      (typeof rawMessage !== "string" || rawMessage.trim().length > 2000)
    ) {
      validationErrors.push("Special requirements message must not exceed 2000 characters");
    }

    if (validationErrors.length > 0) {
      console.warn("Security Alert: Server-side validation rejected enquiry", {
        event: "validation_failed",
        errorCount: validationErrors.length,
        errors: validationErrors,
        country,
        rayId
      });

      return jsonResponse(
        {
          success: false,
          error: "Validation failed",
          details: validationErrors
        },
        400,
        corsHeaders
      );
    }

    // ==============================================================
    // 10. Sanitization & Keyed Exact-Replay Check (Read-Only Before D1 Persistence)
    // ==============================================================
    const validatedData = {
      name: sanitizeInputString(rawName, 100),
      phone: sanitizeInputString(rawPhone, 25),
      email: sanitizeInputString(rawEmail, 100),
      hajjYear: rawHajjYear.trim(),
      packageInterest: rawPackage.trim(),
      numPilgrims: parsedPilgrims,
      heardAbout: sanitizeInputString(rawHeardAbout || "", 50),
      referrerName: sanitizeInputString(rawReferrer || "", 100),
      message: sanitizeInputString(rawMessage || "", 2000)
    };

    const submissionHash = await computeSubmissionHash(env, validatedData);
    if (hasRecentReplay(submissionHash)) {
      console.warn("Security Alert: Duplicate / replayed submission detected", {
        event: "duplicate_submission",
        hashPrefix: submissionHash.slice(0, 12),
        country,
        rayId
      });

      return jsonResponse(
        {
          success: false,
          error: "A duplicate enquiry was recently received. Please wait before submitting again."
        },
        409,
        corsHeaders
      );
    }

    // ==============================================================
    // 11. Server-Side Rule-Based Spam Classification & Repetition Check
    // ==============================================================
    const fingerprintState = await prepareMessageFingerprint(env, validatedData);
    const spamAssessment = classifyEnquiry(validatedData, {
      isRepeatedContent: Boolean(fingerprintState?.isRepeated)
    });

    // ==============================================================
    // 12. Mandatory persistence through the private Admin Worker RPC
    // ==============================================================
    if (!env?.ADMIN_ENQUIRY_SERVICE ||
        typeof env.ADMIN_ENQUIRY_SERVICE.createEnquiry !== "function") {
      console.error("Critical Configuration Error: Admin enquiry Service Binding missing", {
        event: "admin_enquiry_binding_missing",
        environment,
        country,
        rayId
      });
      return jsonResponse(
        { success: false, error: "Enquiry service is temporarily unavailable. Please try again shortly." },
        503,
        corsHeaders
      );
    }

    try {
      // A stable HMAC-derived ID makes a retry idempotent if D1 committed but the RPC response was lost.
      const enquiryId = "HG-" + submissionHash.slice(0, 32).toUpperCase();
      const enquiryPayload = {
        ...validatedData,
        enquiryId,
        source: "Website Form",
        classification: spamAssessment.classification,
        spamScore: spamAssessment.score,
        spamReasons: spamAssessment.reasons
      };

      console.info("Enquiry phone pipeline diagnostic", {
        event: "enquiry_phone_diagnostic",
        stage: "admin_worker_rpc_payload",
        rayId,
        phone: summarizePhoneForDiagnostics(enquiryPayload.phone)
      });

      const persistenceResult = await env.ADMIN_ENQUIRY_SERVICE.createEnquiry(enquiryPayload);
      if (!persistenceResult || persistenceResult.accepted !== true ||
          persistenceResult.enquiryId !== enquiryId) {
        throw new Error("Admin Worker returned an invalid persistence acknowledgement");
      }

      // Record replay & repetition fingerprints ONLY after confirmed D1 acceptance.
      recordReplaySubmission(submissionHash);
      if (fingerprintState) fingerprintState.record();

      console.log("Enquiry accepted by Admin Worker", {
        event: "enquiry_persisted",
        enquiryId,
        duplicate: persistenceResult.duplicate === true,
        classification: spamAssessment.classification,
        spamScore: spamAssessment.score,
        spamReasons: spamAssessment.reasons,
        classifierVersion: spamAssessment.version,
        hajjYear: validatedData.hajjYear,
        numPilgrims: validatedData.numPilgrims,
        messageLength: validatedData.message.length,
        country,
        rayId
      });

      return jsonResponse(
        { success: true, enquiryId, message: "Enquiry submitted successfully" },
        200,
        corsHeaders
      );
    } catch (err) {
      console.error("Failed to persist enquiry through Admin Worker", {
        event: "admin_enquiry_persistence_failed",
        error: err?.message || String(err),
        country,
        rayId
      });
      return jsonResponse(
        { success: false, error: "Unable to process enquiry at this time. Please try again later." },
        500,
        corsHeaders
      );
    }
  },

  // ==============================================================
  // 13. Cloudflare Queue Consumer with Full Validation, Mandatory Auth & Recoverable DLQ
  // ==============================================================
  async queue(batch, env, ctx) {
    const scriptUrl =
      (typeof env?.APPS_SCRIPT_URL === "string" && env.APPS_SCRIPT_URL.trim()) ||
      DEFAULT_APPS_SCRIPT_URL;
    const appsScriptSecret =
      typeof env?.APPS_SCRIPT_SECRET === "string" ? env.APPS_SCRIPT_SECRET.trim() : "";

    for (const message of batch.messages) {
      const data = message?.body;

      // Full Trust-Boundary Validation
      const validation = validateQueuePayload(data);
      if (!validation.valid) {
        console.error("Queue Consumer Error: Invalid or incomplete queue payload", {
          event: "queue_message_invalid",
          messageId: message?.id,
          attempt: message?.attempts || 1,
          errorCount: validation.errors.length,
          errors: validation.errors
        });

        const deadLettered = await routeMessageToDeadLetterQueue(
          env,
          message,
          "invalid_queue_payload",
          validation.errors
        );
        if (!deadLettered && typeof message?.retry === "function") {
          message.retry();
        }
        continue;
      }

      const safe = validation.normalized;

      // Mandatory Apps Script Secret (fail safely and retry rather than sending unauthenticated)
      if (!appsScriptSecret) {
        console.error("Queue Consumer Error: Apps Script authentication secret is missing", {
          event: "apps_script_secret_missing",
          messageId: message?.id,
          enquiryId: safe.enquiryId,
          attempt: message?.attempts || 1
        });

        await handleQueueMessageFailure(
          env,
          message,
          "apps_script_secret_missing",
          "Apps Script authentication secret is not configured"
        );
        continue;
      }

      console.log("Processing verified queue enquiry", {
        event: "queue_processing",
        messageId: message.id,
        attempt: message.attempts || 1,
        enquiryId: safe.enquiryId,
        classification: safe.classification,
        spamScore: safe.spamScore
      });

      try {
        const params = new URLSearchParams();
        params.append("name", safe.name);
        params.append("phone", safe.phone);
        params.append("email", safe.email);
        params.append("hajjYear", safe.hajjYear);
        params.append("packageInterest", safe.packageInterest);
        params.append("numPilgrims", String(safe.numPilgrims));
        params.append("heardAbout", safe.heardAbout);
        params.append("referrerName", safe.referrerName);
        params.append("message", safe.message);
        params.append("enquiryId", safe.enquiryId);
        params.append("source", safe.source);
        params.append("classification", safe.classification);
        params.append("spamScore", String(safe.spamScore));
        params.append("spamReasons", safe.spamReasons);
        params.append("token", appsScriptSecret);

        const response = await fetch(scriptUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded"
          },
          body: params.toString(),
          signal: AbortSignal.timeout(APPS_SCRIPT_TIMEOUT_MS)
        });

        if (!response.ok) {
          const text = await response.text().catch(() => "");
          const isAuthFailure = response.status === 401 || response.status === 403;
          console.error("Google Apps Script HTTP error", {
            event: isAuthFailure ? "apps_script_auth_error" : "apps_script_http_error",
            status: response.status,
            responseSnippet: text.slice(0, 150),
            enquiryId: safe.enquiryId
          });

          const err = new Error(
            isAuthFailure
              ? `Google Apps Script authentication failed (HTTP ${response.status})`
              : `Google Apps Script returned HTTP ${response.status}`
          );
          err.failureReason = isAuthFailure ? "apps_script_auth_error" : "apps_script_http_error";
          throw err;
        }

        let result;
        try {
          result = await response.json();
        } catch {
          console.error("Google Apps Script returned malformed JSON", {
            event: "apps_script_malformed_json",
            enquiryId: safe.enquiryId
          });
          const err = new Error("Google Apps Script returned malformed JSON response");
          err.failureReason = "apps_script_malformed_json";
          throw err;
        }

        if (!result || result.status !== "success") {
          const msg = String(result?.message || "Google Apps Script processing failed");
          const isAuthFailure = /unauthorized|forbidden|invalid token|auth/i.test(msg);
          console.error("Google Apps Script reported failure status", {
            event: isAuthFailure ? "apps_script_auth_error" : "apps_script_failure",
            status: result?.status || "unknown",
            enquiryId: safe.enquiryId
          });

          const err = new Error(msg);
          err.failureReason = isAuthFailure ? "apps_script_auth_error" : "apps_script_failure";
          throw err;
        }

        console.log("Enquiry recorded in Google Sheets", {
          event: "apps_script_success",
          enquiryId: safe.enquiryId,
          classification: safe.classification,
          duplicate: result.duplicate || false
        });

        message.ack();
      } catch (err) {
        const failureReason = err?.failureReason || "apps_script_delivery_error";
        console.error("Queue Consumer processing failure", {
          event: "queue_processing_error",
          enquiryId: safe.enquiryId,
          attempt: message?.attempts || 1,
          failureReason,
          error: err?.message || String(err)
        });

        await handleQueueMessageFailure(
          env,
          message,
          failureReason,
          err?.message || String(err)
        );
      }
    }
  }
};
