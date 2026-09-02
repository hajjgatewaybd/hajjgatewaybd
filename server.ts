import express, { Request, Response, NextFunction } from "express";
import path from "path";
import cors from "cors";
import crypto from "crypto";

const app = express();
const PORT = 3000;
const rootDir = process.cwd();

// Middleware
app.use(express.json({ limit: "32kb" }));
app.use(express.urlencoded({ extended: true, limit: "32kb" }));

const ALLOWED_ORIGINS = [
  "https://hajjgatewaybd.com",
  "https://www.hajjgatewaybd.com",
  "http://localhost:3000"
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || ALLOWED_ORIGINS.includes(origin) || origin.includes("run.app") || origin.includes("localhost")) {
        callback(null, true);
      } else {
        callback(null, true);
      }
    },
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type", "X-Requested-With", "Authorization"]
  })
);

// Security headers
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  next();
});

// ==========================================
// In-Memory Rate Limiter & Replay Cache
// ==========================================
const rateLimitMap = new Map<string, { count: number; startTime: number }>();
const recentSubmissionHashes = new Map<string, number>();
const storedEnquiries: any[] = [];

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 20;
const REPLAY_WINDOW_MS = 5 * 60 * 1000;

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

function isRateLimited(clientIp: string): boolean {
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

function isReplayedSubmission(hash: string): boolean {
  cleanupMemoryCache();
  const now = Date.now();
  const lastSeen = recentSubmissionHashes.get(hash);
  if (lastSeen && now - lastSeen < REPLAY_WINDOW_MS) {
    return true;
  }
  recentSubmissionHashes.set(hash, now);
  return false;
}

function sanitizeFormulaInjection(value: string): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^[=+\-@\t\r\n]/.test(trimmed)) {
    return "'" + trimmed;
  }
  return trimmed;
}

function sanitizeString(value: any, maxLength = 255): string {
  if (typeof value !== "string") return "";
  const cleaned = value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").trim();
  const truncated = cleaned.slice(0, maxLength);
  return sanitizeFormulaInjection(truncated);
}

function isValidEmail(email: string): boolean {
  if (typeof email !== "string") return false;
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 100) return false;
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
  return emailRegex.test(trimmed);
}

function isValidPhone(phone: string): boolean {
  if (typeof phone !== "string") return false;
  const trimmed = phone.trim();
  if (trimmed.length < 6 || trimmed.length > 25) return false;
  const phoneRegex = /^[+]?[0-9\s\-().]{6,25}$/;
  return phoneRegex.test(trimmed);
}

async function verifyTurnstileToken(secretKey: string | undefined, token: string, remoteIp: string) {
  if (!secretKey) {
    return { success: true, warning: "Turnstile secret not configured in preview environment" };
  }
  if (!token || typeof token !== "string" || token.trim().length === 0) {
    return { success: false, error: "Missing Turnstile verification token" };
  }
  try {
    const formData = new URLSearchParams();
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
      return { success: false, error: "Turnstile verification service unavailable" };
    }
    const outcome = await response.json();
    return outcome;
  } catch (err) {
    console.error("Turnstile verification error:", err);
    return { success: false, error: "Turnstile verification network error" };
  }
}

function computeSubmissionHash(data: any): string {
  const normalized = `${(data.name || "").toLowerCase()}|${data.phone || ""}|${(data.email || "").toLowerCase()}|${data.hajjYear || ""}|${data.numPilgrims || 1}`;
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

// ==========================================
// API Routes
// ==========================================

// Health Check
app.get("/api/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    service: "Hajj Gateway Web Server",
    timestamp: new Date().toISOString()
  });
});

// Enquiry / Pre-registration Endpoint
const handleEnquiry = async (req: Request, res: Response) => {
  const clientIp = (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket.remoteAddress || "unknown";

  if (isRateLimited(clientIp)) {
    return res.status(429).json({
      success: false,
      error: "Too many requests. Please wait a few minutes before submitting again."
    });
  }

  const rawBody = req.body;
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    return res.status(400).json({
      success: false,
      error: "Request body must be a valid JSON object"
    });
  }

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

  const VALID_HAJJ_YEARS = ["2027", "2028", "2029"];
  const VALID_PACKAGES = [
    "none",
    "standard",
    "premium",
    "Undecided / Custom Request",
    "Standard Package",
    "Premium Package"
  ];

  const validationErrors: string[] = [];

  if (typeof rawName !== "string" || rawName.trim().length < 2 || rawName.trim().length > 100) {
    validationErrors.push("Name must be between 2 and 100 characters");
  }
  if (!isValidPhone(rawPhone)) {
    validationErrors.push("A valid phone number is required (6-25 digits)");
  }
  if (!isValidEmail(rawEmail)) {
    validationErrors.push("A valid email address is required");
  }
  if (typeof rawHajjYear !== "string" || !VALID_HAJJ_YEARS.includes(rawHajjYear.trim())) {
    validationErrors.push("Target Hajj year must be one of: 2027, 2028, 2029");
  }
  if (typeof rawPackage !== "string" || !VALID_PACKAGES.includes(rawPackage.trim())) {
    validationErrors.push("Please select a valid package option");
  }
  const numPilgrims = parseInt(rawNumPilgrims, 10);
  if (isNaN(numPilgrims) || numPilgrims < 1 || numPilgrims > 50) {
    validationErrors.push("Number of pilgrims must be an integer between 1 and 50");
  }

  if (validationErrors.length > 0) {
    return res.status(400).json({
      success: false,
      error: "Validation failed",
      details: validationErrors
    });
  }

  // Turnstile Verification
  if (process.env.TURNSTILE_SECRET_KEY) {
    const turnstileResult = await verifyTurnstileToken(process.env.TURNSTILE_SECRET_KEY, turnstileToken, clientIp);
    if (!turnstileResult.success) {
      return res.status(403).json({
        success: false,
        error: "Security verification failed. Please refresh and try again."
      });
    }
  }

  const validatedData = {
    name: sanitizeString(rawName, 100),
    phone: sanitizeString(rawPhone, 25),
    email: sanitizeString(rawEmail, 100),
    hajjYear: String(rawHajjYear).trim(),
    packageInterest: String(rawPackage).trim(),
    numPilgrims: numPilgrims,
    heardAbout: sanitizeString(rawHeardAbout || "", 50),
    referrerName: sanitizeString(rawReferrer || "", 100),
    message: sanitizeString(rawMessage || "", 2000)
  };

  const submissionHash = computeSubmissionHash(validatedData);
  if (isReplayedSubmission(submissionHash)) {
    return res.status(409).json({
      success: false,
      error: "A duplicate enquiry was recently received. Please wait before submitting again."
    });
  }

  const enquiryId =
    "HG-" +
    new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14) +
    "-" +
    crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();

  const enquiryRecord = {
    ...validatedData,
    enquiryId,
    submittedAt: new Date().toISOString(),
    source: "Website Form"
  };

  storedEnquiries.push(enquiryRecord);
  console.log(`[Hajj Gateway] New Pre-Registration Enquiry Registered: ${enquiryId} (${validatedData.name}, Year ${validatedData.hajjYear})`);

  // If APPS_SCRIPT_SECRET is provided, optionally forward to Google Apps Script
  if (process.env.APPS_SCRIPT_SECRET) {
    try {
      const scriptUrl =
        "https://script.google.com/macros/s/AKfycbzXYHQPMm_MURizfGY7Xcfbe5EWFvBDsuJ8EK0IsmC96pjg0LHst-OdIixhi2C1dgZRXQ/exec";
      const params = new URLSearchParams();
      params.append("name", validatedData.name);
      params.append("phone", validatedData.phone);
      params.append("email", validatedData.email);
      params.append("hajjYear", validatedData.hajjYear);
      params.append("packageInterest", validatedData.packageInterest);
      params.append("numPilgrims", String(validatedData.numPilgrims));
      params.append("heardAbout", validatedData.heardAbout);
      params.append("referrerName", validatedData.referrerName);
      params.append("message", validatedData.message);
      params.append("enquiryId", enquiryId);
      params.append("source", "Website Form");
      params.append("token", process.env.APPS_SCRIPT_SECRET);

      fetch(scriptUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: params.toString()
      }).catch(err => console.error("Google Apps Script async forwarding error:", err));
    } catch (err) {
      console.warn("Apps Script dispatch skipped:", err);
    }
  }

  return res.json({
    success: true,
    enquiryId,
    message: "Enquiry submitted successfully"
  });
};

app.post("/api/enquiry", handleEnquiry);
app.post("/enquiry", handleEnquiry);

// Chat / AI Assistance endpoint
app.post("/chat", async (req: Request, res: Response) => {
  const rawMessage = typeof req.body?.message === "string" ? req.body.message : "";
  const message = rawMessage.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").trim();

  if (!message) {
    return res.status(400).json({ status: "error", message: "Message is required." });
  }

  const isBangla = /[\u0980-\u09FF]/.test(message);

  if (process.env.GEMINI_API_KEY) {
    try {
      const { GoogleGenAI } = await import("@google/genai");
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const systemInstruction = `You are the authentic Hajj Gateway pilgrimage assistant (হজ্জ গেটওয়ে সহকারী).
You provide helpful, authentic Islamic guidance adhering to the Qur'an and authentic Sunnah of Prophet Muhammad (ﷺ), as well as practical Hajj & Umrah travel advice for Bangladeshi pilgrims.
Response language: ${isBangla ? "Bangla (বাংলা)" : "English"}.
Hajj Gateway details:
- Slogan: Worship. Sunnah. Comfort. (ইবাদাহ। সুন্নাহ। স্বাচ্ছন্দ্য।)
- Location: 169 (Level 2), Fakirerpool, Dhaka 1000, Bangladesh. Hotline: 01710471385. Email: info@hajjgatewaybd.com.
- Pre-Registration: Open for Hajj 2027 (Govt fee 30,000 BDT).
- Packages: Standard Package & Premium Package. Authentic Sunnah guidance, focused on devotion.
Be polite, concise, professional, and respectful.`;

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [
          { role: "user", parts: [{ text: `${systemInstruction}\n\nUser Question: ${message}` }] }
        ]
      });

      const answer = response.text || (isBangla ? "দুঃখিত, বর্তমানে উত্তর প্রদান করা সম্ভব হচ্ছে না।" : "I apologize, I am unable to answer at this moment.");
      return res.json({
        status: "success",
        language: isBangla ? "bangla" : "english",
        answer
      });
    } catch (err) {
      console.error("Gemini Chat generation error:", err);
    }
  }

  // Grounded fallback if Gemini key is not configured
  const fallbackAnswer = isBangla
    ? `আসসালামু 'আলাইকুম! হজ্জ গেটওয়েতে আপনাকে স্বাগতম। রাসূলুল্লাহ (ﷺ)-এর সুন্নাহ মোতাবেক বিশুদ্ধ হজ্জ ও উমরাহর দিকনির্দেশনা ও ২০২৭ সালের প্রাক-নিবন্ধনের তথ্যের জন্য আমাদের হটলাইন ০১৭১০৪৭১৩৮৫ অথবা info@hajjgatewaybd.com-এ যোগাযোগ করতে পারেন।`
    : `Assalamu 'alaikum! Welcome to Hajj Gateway. For authentic Sunnah-guided Hajj & Umrah services and Hajj 2027 pre-registration information, please feel free to submit the pre-registration form or reach us via our hotline 01710471385 or info@hajjgatewaybd.com.`;

  return res.json({
    status: "success",
    language: isBangla ? "bangla" : "english",
    answer: fallbackAnswer
  });
});

// ==========================================
// Static HTML Page & Asset Routing
// ==========================================

// Serve static assets with proper MIME types
app.use(express.static(rootDir, { extensions: ["html"] }));

// Route specific page aliases
app.get("/", (_req: Request, res: Response) => {
  res.sendFile(path.join(rootDir, "index.html"));
});

app.get("/about", (_req: Request, res: Response) => {
  res.sendFile(path.join(rootDir, "about.html"));
});

app.get("/resources", (_req: Request, res: Response) => {
  res.sendFile(path.join(rootDir, "resources.html"));
});

app.get("/faq", (_req: Request, res: Response) => {
  res.sendFile(path.join(rootDir, "faq.html"));
});

app.get("/bn", (_req: Request, res: Response) => {
  res.sendFile(path.join(rootDir, "bn", "index.html"));
});

app.get("/bn/", (_req: Request, res: Response) => {
  res.sendFile(path.join(rootDir, "bn", "index.html"));
});

app.get("/bn/about", (_req: Request, res: Response) => {
  res.sendFile(path.join(rootDir, "bn", "about.html"));
});

app.get("/bn/resources", (_req: Request, res: Response) => {
  res.sendFile(path.join(rootDir, "bn", "resources.html"));
});

app.get("/bn/faq", (_req: Request, res: Response) => {
  res.sendFile(path.join(rootDir, "bn", "faq.html"));
});

// Fallback to index.html
app.use((req: Request, res: Response) => {
  if (req.path.startsWith("/bn")) {
    res.sendFile(path.join(rootDir, "bn", "index.html"));
  } else {
    res.sendFile(path.join(rootDir, "index.html"));
  }
});

// Start Server
app.listen(PORT, "0.0.0.0", () => {
  console.log(`Hajj Gateway Web Server listening on http://0.0.0.0:${PORT}`);
});
