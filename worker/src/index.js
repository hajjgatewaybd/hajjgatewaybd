/**
 * Hajj Gateway - Contact & Pre-Registration API Worker
 * Cloudflare Worker with Queue Producer and Consumer
 *
 * Security Controls Implemented:
 * 1. Strict Endpoint & Method Whitelisting (rejects /wp-json/*, ?rest_route=*, etc. with 404/405)
 * 2. Enforced HTTPS & Content-Type validation
 * 3. Payload Size Limitation (max 32 KB)
 * 4. Comprehensive Server-Side Schema & Type Validation
 * 5. Cloudflare Turnstile Server-Side Token Verification
 * 6. Spreadsheet / CSV Formula Injection Sanitization
 * 7. Rate Limiting & Replay / Duplicate Prevention
 * 8. Queue Consumer Integrity & Schema Re-validation
 * 9. Structured Privacy-Safe Security Logging
 */

// Allowed origins for browser CORS
const ALLOWED_ORIGINS = [
  "https://hajjgatewaybd.com",
  "https://www.hajjgatewaybd.com",
  "http://localhost:3000"
];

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

// In-memory rate limiting and replay cache (per Worker isolate)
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
 * Check and apply rate limiting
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
 * Check for replayed or identical rapid submissions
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
 */
function sanitizeFormulaInjection(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  
  // If starts with formula triggers (=, +, -, @, tab, return)
  if (/^[=+\-@\t\r\n]/.test(trimmed)) {
    return "'" + trimmed;
  }
  return trimmed;
}

/**
 * Sanitizes general string, removing control characters and excessive whitespace
 */
function sanitizeString(value, maxLength = 255) {
  if (typeof value !== "string") return "";
  // Strip null bytes and non-printable control characters except standard newlines/tabs
  const cleaned = value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").trim();
  const truncated = cleaned.slice(0, maxLength);
  return sanitizeFormulaInjection(truncated);
}

/**
 * Validates email format
 */
function isValidEmail(email) {
  if (typeof email !== "string") return false;
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 100) return false;
  // RFC 5322 compliant simplified regex
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
  return emailRegex.test(trimmed);
}

/**
 * Validates phone number format
 */
function isValidPhone(phone) {
  if (typeof phone !== "string") return false;
  const trimmed = phone.trim();
  if (trimmed.length < 6 || trimmed.length > 25) return false;
  // Allow international and domestic format: digits, +, -, space, brackets
  const phoneRegex = /^[+]?[0-9\s\-().]{6,25}$/;
  return phoneRegex.test(trimmed);
}

/**
 * Verify Cloudflare Turnstile token server-side
 */
async function verifyTurnstileToken(secretKey, token, remoteIp) {
  if (!secretKey) {
    // If secret key is not set in environment (e.g. dev/staging preview), log warning
    console.warn("TURNSTILE_SECRET_KEY not configured in environment bindings. Skipping remote verification.");
    return { success: true, warning: "Turnstile secret not configured" };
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
    return outcome;
  } catch (err) {
    console.error("Turnstile verification network error:", err);
    return { success: false, error: "Turnstile verification error" };
  }
}

/**
 * Helper to compute cryptographic hash for duplicate detection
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
    // 2. Strict Endpoint & Route Whitelisting (Root Cause Fix for 15 Aug Incident)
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
        userAgent,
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
    // 3. Method Validation (Only POST allowed)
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
    // 4. Content-Type & Payload Size Validation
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

    const contentLength = parseInt(request.headers.get("Content-Length") || "0", 10);
    if (contentLength > 32 * 1024) { // Max 32 KB payload
      return new Response(
        JSON.stringify({
          success: false,
          error: "Payload too large"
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
    // 5. Rate Limiting Check
    // ==============================================================
    if (isRateLimited(clientIp)) {
      console.warn("Security Alert: Rate limit exceeded for IP:", {
        clientIp,
        country,
        userAgent,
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
    // 6. JSON Parsing & Schema Validation
    // ==============================================================
    let rawBody;
    try {
      rawBody = await request.json();
    } catch (err) {
      console.warn("Security Alert: Malformed JSON payload received:", {
        clientIp,
        country,
        userAgent,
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

    // Extract fields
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

    // Heard About validation
    if (rawHeardAbout && typeof rawHeardAbout === "string" && !VALID_HEARD_ABOUT.includes(rawHeardAbout.trim()) && rawHeardAbout.trim().length > 50) {
      validationErrors.push("Invalid 'Heard about' option");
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
        userAgent,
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
    // 7. Cloudflare Turnstile Server-Side Verification
    // ==============================================================
    if (env.TURNSTILE_SECRET_KEY) {
      const turnstileResult = await verifyTurnstileToken(env.TURNSTILE_SECRET_KEY, turnstileToken, clientIp);
      if (!turnstileResult.success) {
        console.warn("Security Alert: Turnstile verification failed:", {
          error: turnstileResult["error-codes"] || turnstileResult.error,
          clientIp,
          country,
          userAgent,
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
    }

    // ==============================================================
    // 8. Replay / Rapid Duplicate Detection
    // ==============================================================
    const validatedData = {
      name: sanitizeString(rawName, 100),
      phone: sanitizeString(rawPhone, 25),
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
    // 9. Generate Secure Unique Enquiry ID and Enqueue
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
        rayId
      };

      // Send to Cloudflare Queue if bound
      if (env.ENQUIRY_QUEUE && typeof env.ENQUIRY_QUEUE.send === "function") {
        await env.ENQUIRY_QUEUE.send(enquiryPayload);
      } else {
        console.warn("ENQUIRY_QUEUE binding not present. Logging validated enquiry locally.");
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
  // 10. Cloudflare Queue Consumer with Trust Boundary Validation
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
          attempt: message.attempts,
          data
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
        params.append("phone", sanitizeString(data.phone, 25));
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
        if (env.APPS_SCRIPT_SECRET) {
          params.append("token", env.APPS_SCRIPT_SECRET);
        }

        // Dispatch to Google Apps Script
        const response = await fetch(scriptUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded"
          },
          body: params.toString()
        });

        if (!response.ok) {
          const text = await response.text();
          console.error("Google Apps Script HTTP error:", {
            status: response.status,
            response: text.slice(0, 300),
            enquiryId: data.enquiryId
          });

          // Non-200 HTTP response from upstream -> rethrow for Queue retry
          throw new Error(`Google Apps Script returned HTTP ${response.status}`);
        }

        const result = await response.json();
        if (result.status !== "success") {
          console.error("Google Apps Script reported failure status:", {
            result,
            enquiryId: data.enquiryId
          });

          throw new Error(result.message || "Google Apps Script processing failed");
        }

        console.log("Enquiry successfully recorded in Google Sheets:", {
          enquiryId: data.enquiryId,
          duplicate: result.duplicate || false
        });

        // Automatically acknowledged on normal loop termination
        message.ack();

      } catch (err) {
        console.error("Queue Consumer processing failure:", {
          enquiryId: data.enquiryId,
          attempt: message.attempts,
          error: err.message
        });

        // If maximum attempts reached (e.g. 5 retries), acknowledge to prevent poison loop
        if (message.attempts >= 5) {
          console.error("Max queue retry attempts reached for enquiry. Dropping poison message:", data.enquiryId);
          message.ack();
        } else {
          // Re-throw so Cloudflare Queue retries transient failure
          throw err;
        }
      }
    }
  }
};
