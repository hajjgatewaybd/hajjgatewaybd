/**
 * Hajj Gateway - Contact & Pre-Registration API Worker
 * Cloudflare Worker with Queue Producer and Consumer
 *
 * Security Controls Implemented:
 * 1. Strict Endpoint & Method Whitelisting (rejects invalid routes and probes with 404/405)
 * 2. Enforced HTTPS & Content-Type validation
 * 3. Strict 32 KB Payload Size Enforcement (buffered before JSON parsing)
 * 4. Comprehensive Server-Side Schema & Type Validation
 * 5. Fail-Closed Cloudflare Turnstile Server-Side Token Verification with Hostname Check
 * 6. Spreadsheet / CSV Formula Injection Sanitization
 * 7. In-Memory Best-Effort Rate Limiting & Rapid Replay Prevention
 * 8. Queue Consumer Integrity, Timeout via AbortController & Idempotent Google Apps Script Dispatch
 * 9. Structured Privacy-Safe Security Logging (PII Minimized)
 */

// Explicitly allowed origins for browser CORS
const ALLOWED_ORIGINS = [
  "https://hajjgatewaybd.com",
  "https://www.hajjgatewaybd.com",
  "http://localhost:3000",
  "http://localhost:8787"
];

// Production hostnames allowed for Turnstile verification
const ALLOWED_TURNSTILE_HOSTNAMES = [
  "hajjgatewaybd.com",
  "www.hajjgatewaybd.com",
  "localhost",
  "127.0.0.1"
];

// Valid values for schema validation
const VALID_HAJJ_YEARS = ["2027", "2028", "2029"];
const VALID_PACKAGES = [
  "none",
  "standard",
  "premium",
  "custom",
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
  "word-of-mouth",
  "social-media",
  "google-search",
  "recommendation",
  "other",
  ""
];

// In-memory rate limiting and replay cache (best-effort per Worker isolate)
const rateLimitMap = new Map();
const recentSubmissionHashes = new Map();
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_REQUESTS_PER_WINDOW = 5; // Max 5 submissions per 10 mins per IP
const REPLAY_WINDOW_MS = 5 * 60 * 1000; // 5 minutes duplicate block

// Clean up stale rate limit entries periodically
function cleanupMemoryCache() {
  const now = Date.now();
  for (const [ip, data] of rateLimitMap.entries()) {
    if (now - data.startTime > RATE_LIMIT_WINDOW_MS) {
      rateLimitMap.delete(ip);
    }
  }
  for (const [hash, timestamp] of recentSubmissionHashes.entries()) {
    if (now - timestamp > REPLAY_WINDOW_MS) {
      recentSubmissionHashes.delete(hash);
    }
  }
}

/**
 * Check and apply lightweight in-memory rate limiting
 */
function isRateLimited(clientIp) {
  cleanupMemoryCache();
  if (!clientIp || clientIp === "unknown") return false;

  const now = Date.now();
  const entry = rateLimitMap.get(clientIp);

  if (!entry) {
    rateLimitMap.set(clientIp, { count: 1, startTime: now });
    return false;
  }

  if (now - entry.startTime > RATE_LIMIT_WINDOW_MS) {
    rateLimitMap.set(clientIp, { count: 1, startTime: now });
    return false;
  }

  entry.count += 1;
  return entry.count > MAX_REQUESTS_PER_WINDOW;
}

/**
 * Check for replayed or identical rapid submissions (best-effort browser protection)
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
 * Spreadsheet / CSV Formula Injection Defense
 * Prepends single quote if string starts with dangerous characters: =, +, -, @, \t, \r, \n
 * Preserves international phone numbers formatted with leading '+'
 */
function sanitizeFormulaInjection(value, isPhone = false) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  
  // For phone numbers: if it begins with '+' followed strictly by digits/formatting, do not mangle
  if (isPhone && /^\+[0-9\s\-().]{5,24}$/.test(trimmed)) {
    return trimmed;
  }

  // If starts with formula triggers (=, +, -, @, tab, return)
  if (/^[=+\-@\t\r\n]/.test(trimmed)) {
    return "'" + trimmed;
  }
  return trimmed;
}

/**
 * Sanitizes general string, removing control characters and excessive whitespace
 */
function sanitizeString(value, maxLength = 255, isPhone = false) {
  if (typeof value !== "string") return "";
  // Strip null bytes and non-printable control characters
  const cleaned = value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").trim();
  const truncated = cleaned.slice(0, maxLength);
  return sanitizeFormulaInjection(truncated, isPhone);
}

/**
 * Validates email format strictly before sanitization
 */
function isValidEmail(email) {
  if (typeof email !== "string") return false;
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 100) return false;
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
  return emailRegex.test(trimmed);
}

/**
 * Validates phone number format strictly before sanitization
 */
function isValidPhone(phone) {
  if (typeof phone !== "string") return false;
  const trimmed = phone.trim();
  if (trimmed.length < 6 || trimmed.length > 25) return false;
  const phoneRegex = /^[+]?[0-9\s\-().]{6,25}$/;
  return phoneRegex.test(trimmed);
}

/**
 * Verify Cloudflare Turnstile token server-side with fail-closed production check
 */
async function verifyTurnstileToken(secretKey, token, remoteIp, isDevelopment) {
  if (!secretKey) {
    if (isDevelopment) {
      console.warn("TURNSTILE_SECRET_KEY not configured. Allowing in development mode.");
      return { success: true, warning: "Turnstile bypassed in development mode" };
    }
    console.error("Critical Security: TURNSTILE_SECRET_KEY missing in production environment.");
    return { success: false, error: "Turnstile secret key not configured in production" };
  }

  if (!token || typeof token !== "string" || token.trim().length === 0) {
    return { success: false, error: "Missing Turnstile verification token" };
  }

  try {
    const formData = new FormData();
    formData.append("secret", secretKey);
    formData.append("response", token.trim());
    if (remoteIp && remoteIp !== "unknown") {
      formData.append("remoteip", remoteIp);
    }

    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: formData
    });

    if (!response.ok) {
      console.error("Turnstile verification endpoint returned HTTP", response.status);
      return { success: false, error: "Turnstile verification service unavailable" };
    }

    const outcome = await response.json();
    
    // Validate hostname matching if present and not in local development
    if (outcome.success && outcome.hostname && !isDevelopment) {
      if (!ALLOWED_TURNSTILE_HOSTNAMES.includes(outcome.hostname)) {
        console.warn("Security Alert: Turnstile hostname mismatch:", outcome.hostname);
        return { success: false, error: "Security hostname verification mismatch" };
      }
    }

    return outcome;
  } catch (err) {
    console.error("Turnstile verification network error:", err);
    return { success: false, error: "Turnstile verification network error" };
  }
}

/**
 * Helper to compute cryptographic hash for rapid duplicate detection
 */
async function computeSubmissionHash(data) {
  const normalized = `${(data.name || "").toLowerCase()}|${data.phone || ""}|${(data.email || "").toLowerCase()}|${data.hajjYear || ""}|${data.numPilgrims || 1}`;
  const msgBuffer = new TextEncoder().encode(normalized);
  const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const clientIp = request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "unknown";
    const country = request.headers.get("CF-IPCountry") || "unknown";
    const userAgent = request.headers.get("User-Agent") || "unknown";
    const rayId = request.headers.get("CF-Ray") || "unknown";
    const isDevelopment = env.ENVIRONMENT === "development" || url.hostname === "localhost" || url.hostname === "127.0.0.1";

    // Strict CORS: Only set Access-Control-Allow-Origin when the origin is explicitly approved
    const isAllowedOrigin = origin && ALLOWED_ORIGINS.includes(origin);
    const corsHeaders = {
      "X-Content-Type-Options": "nosniff"
    };

    if (isAllowedOrigin) {
      corsHeaders["Access-Control-Allow-Origin"] = origin;
      corsHeaders["Access-Control-Allow-Methods"] = "POST, OPTIONS";
      corsHeaders["Access-Control-Allow-Headers"] = "Content-Type, X-Requested-With";
      corsHeaders["Access-Control-Max-Age"] = "86400";
    }

    // ==============================================================
    // 1. Handle browser preflight (OPTIONS)
    // ==============================================================
    if (request.method === "OPTIONS") {
      // If origin was provided but not approved, reject preflight
      if (origin && !isAllowedOrigin) {
        return new Response(
          JSON.stringify({ success: false, error: "Origin not allowed" }),
          {
            status: 403,
            headers: {
              "Content-Type": "application/json",
              "X-Content-Type-Options": "nosniff"
            }
          }
        );
      }

      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    // ==============================================================
    // 2. HTTPS Enforcement (behind Cloudflare)
    // ==============================================================
    const proto = request.headers.get("x-forwarded-proto") || (url.protocol ? url.protocol.replace(":", "") : "https");
    if (proto === "http" && !isDevelopment) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "HTTPS is required"
        }),
        {
          status: 403,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json"
          }
        }
      );
    }

    // ==============================================================
    // 3. Strict Endpoint & Route Whitelisting
    // ==============================================================
    // Only allow POST to "/" or "/api/enquiry" or "/enquiry"
    const allowedPaths = ["/", "/api/enquiry", "/enquiry"];
    const isAllowedPath = allowedPaths.includes(url.pathname);
    const hasSuspiciousParams = url.searchParams.has("rest_route") || url.pathname.includes("wp-json") || url.pathname.includes("xmlrpc");

    if (!isAllowedPath || hasSuspiciousParams) {
      console.warn("Security Alert: Blocked invalid path/probe access:", {
        path: url.pathname,
        search: url.search,
        method: request.method,
        clientIp,
        country,
        rayId
      });

      return new Response(
        JSON.stringify({
          success: false,
          error: "Endpoint not found"
        }),
        {
          status: 404,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json"
          }
        }
      );
    }

    // ==============================================================
    // 4. Method Validation (Only POST allowed)
    // ==============================================================
    if (request.method !== "POST") {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Method Not Allowed"
        }),
        {
          status: 405,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json"
          }
        }
      );
    }

    // ==============================================================
    // 5. Content-Type Validation
    // ==============================================================
    const contentType = request.headers.get("Content-Type") || "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Content-Type must be application/json"
        }),
        {
          status: 415,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json"
          }
        }
      );
    }

    // ==============================================================
    // 6. Enforce Real 32 KB Payload Size Limit
    // ==============================================================
    const contentLength = parseInt(request.headers.get("Content-Length") || "0", 10);
    if (contentLength > 32 * 1024) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Payload too large (maximum 32 KB)"
        }),
        {
          status: 413,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json"
          }
        }
      );
    }

    let rawText;
    try {
      rawText = await request.text();
    } catch (err) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Unable to read request payload"
        }),
        {
          status: 400,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json"
          }
        }
      );
    }

    if (rawText.length > 32 * 1024) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Payload too large (maximum 32 KB)"
        }),
        {
          status: 413,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json"
          }
        }
      );
    }

    // ==============================================================
    // 7. Rate Limiting Check (Best-effort isolate rate limiter)
    // ==============================================================
    if (isRateLimited(clientIp)) {
      console.warn("Security Alert: Rate limit exceeded for IP:", {
        clientIp,
        country,
        rayId
      });

      return new Response(
        JSON.stringify({
          success: false,
          error: "Too many requests. Please wait a few minutes before submitting again."
        }),
        {
          status: 429,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
            "Retry-After": "600"
          }
        }
      );
    }

    // ==============================================================
    // 8. JSON Parsing & Object Verification
    // ==============================================================
    let rawBody;
    try {
      rawBody = JSON.parse(rawText);
    } catch (err) {
      console.warn("Security Alert: Malformed JSON payload received:", {
        clientIp,
        country,
        rayId
      });

      return new Response(
        JSON.stringify({
          success: false,
          error: "Invalid JSON format"
        }),
        {
          status: 400,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json"
          }
        }
      );
    }

    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Request body must be a valid JSON object"
        }),
        {
          status: 400,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json"
          }
        }
      );
    }

    // Extract canonical fields
    const rawName = rawBody.name;
    const rawPhone = rawBody.phone;
    const rawEmail = rawBody.email;
    const rawHajjYear = rawBody.hajjYear;
    const rawPackage = rawBody.packageInterest;
    const rawNumPilgrims = rawBody.numPilgrims;
    const rawHeardAbout = rawBody.heardAbout;
    const rawReferrer = rawBody.referrerName;
    const rawMessage = rawBody.message;
    const turnstileToken = rawBody.turnstileToken || rawBody["cf-turnstile-response"] || "";

    // -------------------------------------------------------------
    // Comprehensive Server-Side Validation Rules
    // -------------------------------------------------------------
    const validationErrors = [];

    // Name validation
    if (typeof rawName !== "string" || rawName.trim().length < 2 || rawName.trim().length > 100) {
      validationErrors.push("Name must be between 2 and 100 characters");
    }

    // Phone validation
    if (!isValidPhone(rawPhone)) {
      validationErrors.push("A valid phone number is required (6-25 digits)");
    }

    // Email validation
    if (!isValidEmail(rawEmail)) {
      validationErrors.push("A valid email address is required");
    }

    // Target Year validation
    if (typeof rawHajjYear !== "string" || !VALID_HAJJ_YEARS.includes(rawHajjYear.trim())) {
      validationErrors.push("Target Hajj year must be one of: 2027, 2028, 2029");
    }

    // Package validation
    if (typeof rawPackage !== "string" || !VALID_PACKAGES.includes(rawPackage.trim())) {
      validationErrors.push("Please select a valid package option");
    }

    // Pilgrims count validation
    const numPilgrims = parseInt(rawNumPilgrims, 10);
    if (isNaN(numPilgrims) || numPilgrims < 1 || numPilgrims > 50) {
      validationErrors.push("Number of pilgrims must be an integer between 1 and 50");
    }

    // Heard About validation (Strict Whitelist)
    if (rawHeardAbout !== undefined && rawHeardAbout !== null) {
      const heardValue = typeof rawHeardAbout === "string" ? rawHeardAbout.trim() : null;
      if (heardValue === null || !VALID_HEARD_ABOUT.includes(heardValue)) {
        validationErrors.push("Please select a valid 'How did you hear about us' option");
      }
    }

    // Referrer validation (optional)
    if (rawReferrer && (typeof rawReferrer !== "string" || rawReferrer.trim().length > 100)) {
      validationErrors.push("Referrer name must not exceed 100 characters");
    }

    // Message validation (optional)
    if (rawMessage && (typeof rawMessage !== "string" || rawMessage.trim().length > 2000)) {
      validationErrors.push("Special requirements message must not exceed 2000 characters");
    }

    // If validation failed, reject immediately with 400 Bad Request
    if (validationErrors.length > 0) {
      console.warn("Security Alert: Server-side validation rejected enquiry:", {
        errors: validationErrors,
        clientIp,
        country,
        rayId
      });

      return new Response(
        JSON.stringify({
          success: false,
          error: "Validation failed",
          details: validationErrors
        }),
        {
          status: 400,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json"
          }
        }
      );
    }

    // ==============================================================
    // 9. Cloudflare Turnstile Server-Side Verification
    // ==============================================================
    const turnstileResult = await verifyTurnstileToken(env.TURNSTILE_SECRET_KEY, turnstileToken, clientIp, isDevelopment);
    if (!turnstileResult.success) {
      console.warn("Security Alert: Turnstile verification failed:", {
        error: turnstileResult["error-codes"] || turnstileResult.error,
        clientIp,
        country,
        rayId
      });

      return new Response(
        JSON.stringify({
          success: false,
          error: "Security verification failed. Please refresh and try again."
        }),
        {
          status: 403,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json"
          }
        }
      );
    }

    // ==============================================================
    // 10. Replay / Rapid Duplicate Detection
    // ==============================================================
    const validatedData = {
      name: sanitizeString(rawName, 100),
      phone: sanitizeString(rawPhone, 25, true),
      email: sanitizeString(rawEmail, 100),
      hajjYear: rawHajjYear.trim(),
      packageInterest: rawPackage.trim(),
      numPilgrims: numPilgrims,
      heardAbout: sanitizeString(rawHeardAbout || "", 50),
      referrerName: sanitizeString(rawReferrer || "", 100),
      message: sanitizeString(rawMessage || "", 2000)
    };

    const submissionHash = await computeSubmissionHash(validatedData);
    if (isReplayedSubmission(submissionHash)) {
      console.warn("Security Alert: Duplicate / replayed submission detected:", {
        hash: submissionHash,
        clientIp,
        country,
        rayId
      });

      return new Response(
        JSON.stringify({
          success: false,
          error: "A duplicate enquiry was recently received. Please wait before submitting again."
        }),
        {
          status: 409,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json"
          }
        }
      );
    }

    // ==============================================================
    // 11. Generate Secure Unique Enquiry ID and Enqueue
    // ==============================================================
    try {
      const enquiryId =
        "HG-" +
        new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14) +
        "-" +
        crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();

      // Note: turnstileToken is strictly stripped and NOT forwarded to queue
      const enquiryPayload = {
        ...validatedData,
        enquiryId,
        source: "Website Form",
        submittedAt: new Date().toISOString(),
        clientCountry: country,
        rayId
      };

      // Send to Cloudflare Queue if bound
      if (env.ENQUIRY_QUEUE && typeof env.ENQUIRY_QUEUE.send === "function") {
        await env.ENQUIRY_QUEUE.send(enquiryPayload);
      } else {
        console.warn("ENQUIRY_QUEUE binding not present. Logged validated enquiry locally with ID:", enquiryId);
      }

      console.log("Enquiry validated and queued successfully:", {
        enquiryId,
        hajjYear: validatedData.hajjYear,
        numPilgrims: validatedData.numPilgrims,
        clientCountry: country,
        rayId
      });

      return new Response(
        JSON.stringify({
          success: true,
          enquiryId,
          message: "Enquiry submitted successfully"
        }),
        {
          status: 200,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json"
          }
        }
      );

    } catch (err) {
      console.error("Failed to enqueue enquiry:", {
        error: err?.message || String(err),
        rayId
      });

      return new Response(
        JSON.stringify({
          success: false,
          error: "Unable to process enquiry at this time. Please try again later."
        }),
        {
          status: 500,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json"
          }
        }
      );
    }
  },

  // ==============================================================
  // 12. Cloudflare Queue Consumer with Trust Boundary Validation
  // ==============================================================
  async queue(batch, env, ctx) {
    const scriptUrl =
      "https://script.google.com/macros/s/AKfycbzXYHQPMm_MURizfGY7Xcfbe5EWFvBDsuJ8EK0IsmC96pjg0LHst-OdIixhi2C1dgZRXQ/exec";

    for (const message of batch.messages) {
      const data = message.body;

      // -----------------------------------------------------------
      // Queue Consumer Trust Boundary: Re-validate Message Schema
      // -----------------------------------------------------------
      if (!data || typeof data !== "object" || !data.name || !data.phone || !data.email || !data.enquiryId) {
        console.error("Queue Consumer Error: Discarding corrupted/malformed queue message:", {
          messageId: message.id,
          attempt: message.attempts
        });
        // Acknowledge and discard corrupted message to prevent infinite retry loops
        message.ack();
        continue;
      }

      console.log("Processing verified queue enquiry:", {
        messageId: message.id,
        attempt: message.attempts,
        enquiryId: data.enquiryId
      });

      try {
        // Build URLSearchParams with formula injection protection
        const params = new URLSearchParams();
        params.append("name", sanitizeString(data.name, 100));
        params.append("phone", sanitizeString(data.phone, 25, true));
        params.append("email", sanitizeString(data.email, 100));
        params.append("hajjYear", sanitizeString(data.hajjYear, 10));
        params.append("packageInterest", sanitizeString(data.packageInterest, 50));
        params.append("numPilgrims", String(data.numPilgrims || 1));
        params.append("heardAbout", sanitizeString(data.heardAbout, 50));
        params.append("referrerName", sanitizeString(data.referrerName, 100));
        params.append("message", sanitizeString(data.message, 2000));
        params.append("enquiryId", sanitizeString(data.enquiryId, 50));
        params.append("source", sanitizeString(data.source || "Website Form", 50));

        // Secret token for Google Apps Script verification
        if (env.APPS_SCRIPT_SECRET || env.SECRET_TOKEN) {
          params.append("token", env.APPS_SCRIPT_SECRET || env.SECRET_TOKEN);
        }

        // Dispatch to Google Apps Script with 15-second AbortController timeout
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15000);

        let response;
        try {
          response = await fetch(scriptUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/x-www-form-urlencoded"
            },
            body: params.toString(),
            signal: controller.signal
          });
        } finally {
          clearTimeout(timeoutId);
        }

        if (!response.ok) {
          const text = await response.text();
          console.error("Google Apps Script HTTP error:", {
            status: response.status,
            response: text.slice(0, 200),
            enquiryId: data.enquiryId
          });

          // Non-200 HTTP response from upstream -> rethrow for Queue retry
          throw new Error(`Google Apps Script returned HTTP ${response.status}`);
        }

        const result = await response.json();
        if (result.status !== "success" && !result.duplicate) {
          console.error("Google Apps Script reported failure status:", {
            resultStatus: result.status,
            enquiryId: data.enquiryId
          });

          throw new Error(result.message || "Google Apps Script processing failed");
        }

        console.log("Enquiry successfully recorded in Google Sheets:", {
          enquiryId: data.enquiryId,
          duplicate: result.duplicate || false
        });

        // Acknowledge successfully processed message
        message.ack();

      } catch (err) {
        console.error("Queue Consumer processing failure:", {
          enquiryId: data.enquiryId,
          attempt: message.attempts,
          error: err?.message || String(err)
        });

        // If maximum attempts reached (5 retries), acknowledge to prevent poison loop
        if (message.attempts >= 5) {
          console.error("Max queue retry attempts reached. Acknowledging poison message:", data.enquiryId);
          message.ack();
        } else {
          // Re-throw so Cloudflare Queue retries transient failure
          throw err;
        }
      }
    }
  }
};


