/**
 * Hajj Gateway - Contact & Pre-Registration API Worker
 * Cloudflare Worker with Queue Producer and Consumer
 *
 * Security & Anti-Abuse Controls:
 * 1. Strict Endpoint & Method Whitelisting (rejects /wp-json/*, ?rest_route=*, etc. with 404/405)
 * 2. Content-Type & Payload Size Validation (max 32 KB, enforces actual body size)
 * 3. Trustworthy Client IP Extraction (CF-Connecting-IP only in production)
 * 4. Distributed Edge Rate Limiting (Cloudflare WAF Rule + optional RATE_LIMITER binding + per-isolate burst fallback)
 * 5. Fail-Closed Cloudflare Turnstile Verification (with hostname check & safe Siteverify error handling)
 * 6. Server-Side Honeypot Detection (silent isolation/rejection without mechanism disclosure)
 * 7. Comprehensive Server-Side Schema, Type & Phone Validation (international-friendly)
 * 8. Exact Replay Prevention & Privacy-Safe Behavioural Message Repetition Detection
 * 9. Configurable Rule-Based Spam Classification (NORMAL / SUSPICIOUS / SPAM)
 * 10. Spreadsheet / CSV Formula Injection Sanitization
 * 11. Queue Consumer Integrity, Graceful Classification Normalization & Schema Re-validation
 * 12. Structured Privacy-Safe Security Logging (no secrets, tokens, or unnecessary PII)
 */

import {
  CLASSIFICATIONS,
  DEFAULT_SPAM_CONFIG,
  SPAM_CLASSIFIER_VERSION,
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

const DEFAULT_APPS_SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbzXYHQPMm_MURizfGY7Xcfbe5EWFvBDsuJ8EK0IsmC96pjg0LHst-OdIixhi2C1dgZRXQ/exec";

const MAX_PAYLOAD_BYTES = 32 * 1024;
const TURNSTILE_TIMEOUT_MS = 5000;
const APPS_SCRIPT_TIMEOUT_MS = 10000;

// Valid values for schema validation
const VALID_HAJJ_YEARS = ["2027", "2028", "2029", "Not Sure Yet"];
const VALID_PACKAGES = [
  "none",
  "standard",
  "premium",
  "Undecided / Custom Request",
  "Standard Package",
  "Premium Package"
];
const VALID_HEARD_ABOUT = [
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
      // Fail open on optional binding transient error and fall back to isolate guard + WAF
      console.warn("Security Notice: RATE_LIMITER binding error, continuing with fallback:", {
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
 * Check for exact rapid duplicate/replayed submissions (5-minute window).
 */
function isReplayedSubmission(hash) {
  cleanupMemoryCache();
  const now = Date.now();
  const lastSeen = recentSubmissionHashes.get(hash);

  if (lastSeen && now - lastSeen < REPLAY_WINDOW_MS) {
    return true;
  }

  recentSubmissionHashes.set(hash, now);
  return false;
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
  const cleaned = value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").trim();
  const truncated = cleaned.slice(0, maxLength);
  return sanitizeFormulaInjection(truncated);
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

  // Reject consecutive punctuation spam like "---" or "..."
  if (/[\-.()]{3,}/.test(trimmed)) return false;

  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 6 && digits.length <= 15;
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
 * Verify Cloudflare Turnstile token server-side with fail-closed production enforcement.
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

    // Optional action check if explicitly configured
    if (
      typeof env?.EXPECTED_TURNSTILE_ACTION === "string" &&
      env.EXPECTED_TURNSTILE_ACTION.trim().length > 0 &&
      outcome.action !== env.EXPECTED_TURNSTILE_ACTION.trim()
    ) {
      return {
        success: false,
        actionMismatch: true,
        error: "Turnstile action verification failed"
      };
    }

    return {
      success: true,
      hostname: receivedHostname
    };
  } catch (err) {
    return {
      success: false,
      serviceError: true,
      error: err?.name === "TimeoutError" ? "Turnstile verification timeout" : "Turnstile verification network error"
    };
  }
}

/**
 * Compute SHA-256 hex digest of a string.
 */
async function sha256Hex(input) {
  const msgBuffer = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Compute exact replay hash including packageInterest and normalized message,
 * so pilgrims updating their package choice or message are not blocked as duplicates.
 */
async function computeSubmissionHash(data) {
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
  return sha256Hex(normalized);
}

/**
 * Privacy-safe behavioural check for repeated or highly similar message content
 * across recent submissions (stores only hashes and shingle integers, no PII or raw text).
 */
async function checkAndRecordMessageRepetition(data) {
  cleanupMemoryCache();
  const normalizedMsg = normalizeMessageText(data.message || "");
  if (normalizedMsg.length < DEFAULT_SPAM_CONFIG.minMessageLengthForSimilarity) {
    return false;
  }

  const msgHash = await sha256Hex(normalizedMsg);
  const contactHash = await sha256Hex(
    `${(data.email || "").trim().toLowerCase()}|${(data.phone || "").trim()}`
  );
  const shingles = buildShingleHashes(normalizedMsg);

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

  recentMessageFingerprints.set(`${msgHash}:${contactHash}:${Date.now()}`, {
    msgHash,
    contactHash,
    shingles,
    timestamp: Date.now()
  });

  return isRepeated;
}

/**
 * Normalize classification metadata in Queue Consumer to preserve backward compatibility
 * even if an older or malformed message lacks classification fields.
 */
function normalizeQueueClassification(data) {
  const validClassifications = Object.values(CLASSIFICATIONS);
  const classification =
    typeof data.classification === "string" &&
    validClassifications.includes(data.classification.trim().toUpperCase())
      ? data.classification.trim().toUpperCase()
      : CLASSIFICATIONS.NORMAL;

  const parsedScore = Number(data.spamScore);
  const spamScore =
    Number.isFinite(parsedScore) && parsedScore >= 0 ? Math.round(parsedScore) : 0;

  let spamReasons = "";
  if (Array.isArray(data.spamReasons)) {
    spamReasons = data.spamReasons
      .filter((r) => typeof r === "string" && r.trim().length > 0)
      .map((r) => sanitizeString(r, 50))
      .slice(0, 15)
      .join(",");
  } else if (typeof data.spamReasons === "string") {
    spamReasons = sanitizeString(data.spamReasons, 250);
  }

  return { classification, spamScore, spamReasons };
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
    // 7. Fail-Closed Cloudflare Turnstile Verification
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

      // Generic error without disclosing honeypot detection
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
    // 10. Sanitization & Exact Replay Prevention
    // ==============================================================
    const validatedData = {
      name: sanitizeString(rawName, 100),
      phone: sanitizeString(rawPhone, 25),
      email: sanitizeString(rawEmail, 100),
      hajjYear: rawHajjYear.trim(),
      packageInterest: rawPackage.trim(),
      numPilgrims: parsedPilgrims,
      heardAbout: sanitizeString(rawHeardAbout || "", 50),
      referrerName: sanitizeString(rawReferrer || "", 100),
      message: sanitizeString(rawMessage || "", 2000)
    };

    const submissionHash = await computeSubmissionHash(validatedData);
    if (isReplayedSubmission(submissionHash)) {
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
    //     (Never trusts frontend-supplied classification fields)
    // ==============================================================
    const isRepeatedContent = await checkAndRecordMessageRepetition(validatedData);
    const spamAssessment = classifyEnquiry(validatedData, { isRepeatedContent });

    // ==============================================================
    // 12. Generate Secure Unique Enquiry ID and Enqueue
    // ==============================================================
    try {
      const enquiryId =
        "HG-" +
        new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14) +
        "-" +
        crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();

      const enquiryPayload = {
        ...validatedData,
        enquiryId,
        source: "Website Form",
        submittedAt: new Date().toISOString(),
        clientCountry: country,
        rayId,
        classification: spamAssessment.classification,
        spamScore: spamAssessment.score,
        spamReasons: spamAssessment.reasons,
        classifierVersion: spamAssessment.version
      };

      if (env?.ENQUIRY_QUEUE && typeof env.ENQUIRY_QUEUE.send === "function") {
        await env.ENQUIRY_QUEUE.send(enquiryPayload);
      } else {
        console.warn("ENQUIRY_QUEUE binding not present. Logging validated enquiry locally.");
      }

      console.log("Enquiry validated and queued", {
        event: "enquiry_queued",
        enquiryId,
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
        {
          success: true,
          enquiryId,
          message: "Enquiry submitted successfully"
        },
        200,
        corsHeaders
      );
    } catch (err) {
      console.error("Failed to enqueue enquiry", {
        event: "queue_send_failed",
        error: err?.message || String(err),
        rayId
      });

      return jsonResponse(
        {
          success: false,
          error: "Unable to process enquiry at this time. Please try again later."
        },
        500,
        corsHeaders
      );
    }
  },

  // ==============================================================
  // 13. Cloudflare Queue Consumer with Trust Boundary Validation
  // ==============================================================
  async queue(batch, env, ctx) {
    const scriptUrl =
      (typeof env?.APPS_SCRIPT_URL === "string" && env.APPS_SCRIPT_URL.trim()) ||
      DEFAULT_APPS_SCRIPT_URL;

    for (const message of batch.messages) {
      const data = message?.body;

      // Trust Boundary: Re-validate core fields without leaking PII in error logs
      if (
        !data ||
        typeof data !== "object" ||
        typeof data.name !== "string" ||
        !data.name.trim() ||
        typeof data.phone !== "string" ||
        !data.phone.trim() ||
        typeof data.email !== "string" ||
        !data.email.trim() ||
        typeof data.enquiryId !== "string" ||
        !data.enquiryId.trim()
      ) {
        console.error("Queue Consumer Error: Discarding corrupted/malformed queue message", {
          event: "queue_message_invalid",
          messageId: message?.id,
          attempt: message?.attempts
        });
        message.ack();
        continue;
      }

      const { classification, spamScore, spamReasons } = normalizeQueueClassification(data);

      console.log("Processing verified queue enquiry", {
        event: "queue_processing",
        messageId: message.id,
        attempt: message.attempts,
        enquiryId: data.enquiryId,
        classification,
        spamScore
      });

      try {
        const params = new URLSearchParams();
        params.append("name", sanitizeString(data.name, 100));
        params.append("phone", sanitizeString(data.phone, 25));
        params.append("email", sanitizeString(data.email, 100));
        params.append("hajjYear", sanitizeString(String(data.hajjYear || ""), 20));
        params.append("packageInterest", sanitizeString(String(data.packageInterest || ""), 50));
        params.append("numPilgrims", String(parseInt(data.numPilgrims, 10) || 1));
        params.append("heardAbout", sanitizeString(String(data.heardAbout || ""), 50));
        params.append("referrerName", sanitizeString(String(data.referrerName || ""), 100));
        params.append("message", sanitizeString(String(data.message || ""), 2000));
        params.append("enquiryId", sanitizeString(data.enquiryId, 50));
        params.append("source", sanitizeString(String(data.source || "Website Form"), 50));

        // Backward-compatible classification fields for Google Apps Script & Sheets
        params.append("classification", classification);
        params.append("spamScore", String(spamScore));
        params.append("spamReasons", spamReasons);

        if (env?.APPS_SCRIPT_SECRET) {
          params.append("token", env.APPS_SCRIPT_SECRET);
        }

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
          console.error("Google Apps Script HTTP error", {
            event: "apps_script_http_error",
            status: response.status,
            responseSnippet: text.slice(0, 150),
            enquiryId: data.enquiryId
          });

          throw new Error(`Google Apps Script returned HTTP ${response.status}`);
        }

        const result = await response.json();
        if (!result || result.status !== "success") {
          console.error("Google Apps Script reported failure status", {
            event: "apps_script_failure",
            status: result?.status || "unknown",
            enquiryId: data.enquiryId
          });

          throw new Error(result?.message || "Google Apps Script processing failed");
        }

        console.log("Enquiry recorded in Google Sheets", {
          event: "apps_script_success",
          enquiryId: data.enquiryId,
          classification,
          duplicate: result.duplicate || false
        });

        message.ack();
      } catch (err) {
        console.error("Queue Consumer processing failure", {
          event: "queue_retry_or_drop",
          enquiryId: data.enquiryId,
          attempt: message.attempts,
          error: err?.message || String(err)
        });

        if (message.attempts >= 5) {
          console.error("Max queue retry attempts reached. Dropping poison message", {
            event: "queue_poison_dropped",
            enquiryId: data.enquiryId
          });
          message.ack();
        } else {
          throw err;
        }
      }
    }
  }
};
