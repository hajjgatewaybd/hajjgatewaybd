/**
 * Hajj Gateway - Rule-Based Spam & Abuse Classification Engine
 *
 * Lightweight, deterministic, zero-dependency classifier designed to identify
 * unsolicited commercial/directory/SEO spam while avoiding false positives on
 * genuine Bangladesh and overseas Hajj/Umrah pilgrim enquiries.
 */

export const SPAM_CLASSIFIER_VERSION = "1.1.0";

export const CLASSIFICATIONS = Object.freeze({
  NORMAL: "NORMAL",
  SUSPICIOUS: "SUSPICIOUS",
  SPAM: "SPAM"
});

export const REASON_CODES = Object.freeze({
  PROMOTIONAL_PHRASE: "PROMOTIONAL_PHRASE",
  MULTIPLE_PROMOTIONAL_PHRASES: "MULTIPLE_PROMOTIONAL_PHRASES",
  EXTERNAL_PROMOTIONAL_URL: "EXTERNAL_PROMOTIONAL_URL",
  UNRELATED_PROMOTIONAL_CONTEXT: "UNRELATED_PROMOTIONAL_CONTEXT",
  ARTIFICIAL_PHONE: "ARTIFICIAL_PHONE",
  REPEATED_MESSAGE_CONTENT: "REPEATED_MESSAGE_CONTENT",
  COMMERCIAL_SENDER_PATTERN: "COMMERCIAL_SENDER_PATTERN"
});

/**
 * Default configurable scoring thresholds and rule weights.
 * Adjust weights or thresholds here without changing classification flow.
 */
export const DEFAULT_SPAM_CONFIG = {
  thresholds: {
    suspicious: 3, // score >= 3 and < 6 => SUSPICIOUS
    spam: 6        // score >= 6 => SPAM
  },
  weights: {
    promotionalPhrase: 3,
    multiplePromotionalPhrasesBonus: 2,
    externalPromotionalUrl: 2,
    unrelatedPromotionalContext: 3,
    artificialPhone: 1,
    repeatedMessageContent: 2,
    commercialSenderPattern: 1
  },
  minMessageLengthForSimilarity: 25,
  similarityThreshold: 0.75,
  trustedDomains: [
    "hajjgatewaybd.com",
    "www.hajjgatewaybd.com",
    "hajj.gov.bd",
    "www.hajj.gov.bd",
    "preregistration.hajj.gov.bd",
    "nusuk.sa",
    "www.nusuk.sa",
    "maps.google.com",
    "maps.app.goo.gl",
    "goo.gl"
  ],
  urlShortenerDomains: [
    "bit.ly",
    "tinyurl.com",
    "t.co",
    "rb.gy",
    "cutt.ly",
    "shorturl.at",
    "is.gd",
    "ow.ly"
  ],
  disposableEmailDomains: [
    "mailinator.com",
    "tempmail.com",
    "guerrillamail.com",
    "10minutemail.com",
    "yopmail.com",
    "trashmail.com",
    "sharklasers.com"
  ],
  commercialEmailPrefixes: [
    "seo",
    "backlink",
    "backlinks",
    "guestpost",
    "outreach",
    "marketing",
    "promo",
    "promotions",
    "directory",
    "listing",
    "listings",
    "noreply",
    "no-reply",
    "businessdev"
  ]
};

// Promotional / B2B / directory / SEO solicitation phrases (case-insensitive)
const PROMOTIONAL_PHRASE_PATTERNS = [
  /\b(?:free|complimentary)\s+(?:business\s+|travel\s+|company\s+)?listing\b/i,
  /\bcatalog(?:ue)?\s+registration\b/i,
  /\bquick\s+registration\s+link\b/i,
  /\bclaim\s+your\s+(?:free\s+)?(?:listing|profile|business|company|agency|page)\b/i,
  /\b(?:travel|business|company|web|online|verified)\s+(?:directory|catalog|catalogue)\b/i,
  /\b(?:listed|added|featured)\s+(?:your|in\s+our)\s+(?:company|business|agency|website|brand|directory|catalog)\b/i,
  /\bsubmit\s+your\s+(?:site|website|business|agency|listing)\b/i,
  /\bregister\s+your\s+(?:site|website|business|agency|company|listing|profile)\b/i,
  /\bboost\s+your\s+(?:business|brand|visibility|sales|traffic|ranking|rankings|seo)\b/i,
  /\bgrow\s+your\s+(?:business|traffic|revenue|leads|bookings)\b/i,
  /\b(?:seo|search\s+engine\s+optimization)\s+(?:service|services|package|packages|audit|agency|expert|proposal)\b/i,
  /\bfirst\s+page\s+of\s+google\b/i,
  /\brank\s*(?:#?\s*1|number\s+one)\s+on\s+google\b/i,
  /\b(?:quality\s+|high[\s-]da\s+)?backlinks?\b/i,
  /\bguest\s+post(?:ing|s)?\b/i,
  /\blink\s+building\b/i,
  /\b(?:increase|drive|more)\s+(?:website\s+)?traffic\b/i,
  /\blead\s+generation\b/i,
  /\bdigital\s+marketing\s+(?:service|services|agency|proposal|offer)\b/i,
  /\bwebsite\s+(?:redesign|development|design)\s+(?:service|services|offer|proposal)\b/i,
  /\badvertising\s+(?:opportunity|package|space|slot)\b/i,
  /\bsponsored\s+(?:post|article|listing)\b/i,
  /\baffiliate\s+program\b/i,
  /\bbulk\s+(?:email|sms|whatsapp)\b/i,
  /\b(?:crypto|forex|binary\s+options|online\s+casino|gambling|betting\s+site)\b/i,
  /\bguaranteed\s+(?:roi|leads|traffic|clicks)\b/i,
  /\bclick\s+here\s+to\s+(?:claim|register|verify\s+your\s+listing)\b/i,
  /ফ্রি\s*লিস্টিং/i,
  /এসইও\s*সার্ভিস/i,
  /বিজ্ঞাপন\s*দিন/i
];

// Positive B2B / unsolicited vendor pitch context (cannot be bypassed by stuffing "Hajj" or "2027")
const VENDOR_PITCH_PATTERNS = [
  /\bwe\s+(?:help|offer|provide|specialize\s+in|added|listed)\b.{0,45}\b(?:agencies|businesses|websites|companies|clients|listings)\b/i,
  /\byour\s+(?:website|site|company|agency|business|brand|domain)\b.{0,45}\b(?:listing|catalog|catalogue|directory|traffic|seo|ranking|visitors|visibility|redesign)\b/i,
  /\b(?:partner\s+with\s+us|partnership\s+proposal|business\s+proposal|collaboration\s+offer|marketing\s+partnership)\b/i,
  /\bunsubscribe\b/i,
  /\bmarketing\s+team\b/i
];

// Specific pilgrimage-intent signals (requires genuine pilgrimage terminology or pilgrim-specific
// travel phrasing so generic commercial words like "package" or "registration" alone cannot evade detection)
const PILGRIMAGE_INTENT_PATTERNS = [
  /\b(?:hajj|haj|umrah|omrah|pilgrim|pilgrims|pilgrimage|makkah|mecca|madinah|medina|kaaba|haram|ihram|tawaf|sai|mina|arafat|muzdalifah|ziyarat|zamzam|mahram|assalamu|alaikum|inshaallah)\b/i,
  /\b(?:my|our)\s+(?:family|parents|mother|father|wife|husband|spouse|children|elderly|senior\s+parents|trip|group)\b/i,
  /\b(?:wheelchair\s+assistance|room\s*sharing|quad\s+room|triple\s+room|double\s+room|standard\s+package|premium\s+package|pre-?registration|from\s+dhaka)\b/i,
  /\b(?:inquire|inquiring|enquire|enquiring|looking\s+for|interested\s+in|book|booking)\b.{0,30}\b(?:hajj|umrah|pilgrims?)\b/i,
  /(?:হজ্জ|হজ্ব|হজ|উমরাহ|উমরা|ওমরাহ|মক্কা|মদিনা|মদীনা|হারাম|কাবা|ইহরাম|তাওয়াফ|তাওয়াফ|যিয়ারত|যিয়ারত|হজ্জযাত্রী|আসসালামু)/
];

// Suspicious promotional URL path or query indicators
const PROMO_URL_INDICATOR_PATTERN =
  /\/(?:register|signup|sign-up|claim|listing|listings|directory|catalog|catalogue|promo|offer|seo|partner|advertise)(?:\/|\?|$)|[?&](?:ref|utm_source|utm_medium|utm_campaign|aff|promo)=/i;

/**
 * Extract URLs found in text.
 */
export function extractUrls(text) {
  if (typeof text !== "string" || !text) return [];
  const matches = text.match(/(?:https?:\/\/|www\.)[^\s<>"')]+/gi);
  return matches || [];
}

/**
 * Extract hostname from a URL string safely.
 */
function getUrlHostname(rawUrl) {
  try {
    const normalized = rawUrl.toLowerCase().startsWith("www.")
      ? `https://${rawUrl}`
      : rawUrl;
    return new URL(normalized).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/**
 * Normalize text for duplicate/similarity comparison.
 */
export function normalizeMessageText(message) {
  if (typeof message !== "string") return "";
  return message
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Generate hashed 3-word shingles for similarity checks.
 * Supports an optional per-isolate integer salt so stored shingle sets are keyed.
 */
export function buildShingleHashes(normalizedText, salt = 0) {
  const words = normalizedText.split(" ").filter(Boolean);
  const hashes = new Set();

  if (words.length < 3) {
    if (words.length > 0) {
      hashes.add((fnv1a32(words.join(" ")) ^ salt) >>> 0);
    }
    return hashes;
  }

  for (let i = 0; i <= words.length - 3; i++) {
    hashes.add((fnv1a32(`${words[i]} ${words[i + 1]} ${words[i + 2]}`) ^ salt) >>> 0);
  }
  return hashes;
}

function fnv1a32(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Compute Jaccard similarity between two Sets of shingle hashes.
 */
export function computeSetJaccard(setA, setB) {
  if (!setA || !setB || setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  const [smaller, larger] = setA.size <= setB.size ? [setA, setB] : [setB, setA];
  for (const item of smaller) {
    if (larger.has(item)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Detect obviously artificial or placeholder phone numbers as a WEAK indicator only (+1).
 * Never rejects international numbers or treats sequential digits as conclusive spam evidence.
 */
export function isArtificialPhoneNumber(phone) {
  if (typeof phone !== "string") return false;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 6) return false;

  // All identical digits (e.g. 00000000, 1111111111)
  if (/^(\d)\1+$/.test(digits)) {
    return true;
  }

  // Very low digit entropy (at most 2 unique digits across 8+ digits, e.g. 0101010101)
  const uniqueDigits = new Set(digits.split(""));
  if (digits.length >= 8 && uniqueDigits.size <= 2) {
    return true;
  }

  // Long consecutive ascending/descending sequence (7+ digits, e.g. 1234567, 0123456, 9876543)
  const ascending = "01234567890123456789";
  const descending = "98765432109876543210";
  for (let i = 0; i <= digits.length - 7; i++) {
    const slice = digits.slice(i, i + 7);
    if (ascending.includes(slice) || descending.includes(slice)) {
      return true;
    }
  }

  // Common synthetic 6+ repeating digit tail (e.g. 01700000000) or North American 555-01xx fiction block
  if (/(\d)\1{5,}$/.test(digits)) {
    return true;
  }
  if (/^1?55501\d{2}$/.test(digits)) {
    return true;
  }

  return false;
}

/**
 * Classify an enquiry using configurable, deterministic rules.
 *
 * @param {Object} data - Sanitized submission fields { name, phone, email, message }
 * @param {Object} [options]
 * @param {boolean} [options.isRepeatedContent=false] - Whether normalized message matches recent non-identical submissions
 * @param {Object} [options.config=DEFAULT_SPAM_CONFIG] - Optional custom config
 * @returns {{ classification: string, score: number, reasons: string[], version: string }}
 */
export function classifyEnquiry(data, options = {}) {
  const config = options.config || DEFAULT_SPAM_CONFIG;
  const weights = config.weights || DEFAULT_SPAM_CONFIG.weights;
  const thresholds = config.thresholds || DEFAULT_SPAM_CONFIG.thresholds;

  const message = typeof data?.message === "string" ? data.message : "";
  const name = typeof data?.name === "string" ? data.name : "";
  const phone = typeof data?.phone === "string" ? data.phone : "";
  const email = typeof data?.email === "string" ? data.email : "";
  const referrerName = typeof data?.referrerName === "string" ? data.referrerName : "";

  const textToInspect = [message, referrerName].filter(Boolean).join(" ").trim();
  const reasons = [];
  let score = 0;

  // 1. Promotional / commercial phrases
  let promoMatchCount = 0;
  for (const pattern of PROMOTIONAL_PHRASE_PATTERNS) {
    if (pattern.test(textToInspect) || pattern.test(name)) {
      promoMatchCount++;
    }
  }

  if (promoMatchCount > 0) {
    score += weights.promotionalPhrase;
    reasons.push(REASON_CODES.PROMOTIONAL_PHRASE);
    if (promoMatchCount >= 2) {
      score += weights.multiplePromotionalPhrasesBonus;
      reasons.push(REASON_CODES.MULTIPLE_PROMOTIONAL_PHRASES);
    }
  }

  // 2. Pilgrimage intent & Vendor pitch checks
  const hasPilgrimageIntent = PILGRIMAGE_INTENT_PATTERNS.some((p) => p.test(message));
  const hasVendorPitch = VENDOR_PITCH_PATTERNS.some((p) => p.test(message));

  // 3. External URL analysis (avoid penalizing benign pilgrim links)
  const urls = extractUrls(message);
  let hasUnsolicitedPromoUrl = false;
  if (urls.length > 0) {
    for (const rawUrl of urls) {
      const hostname = getUrlHostname(rawUrl);
      const isTrusted = config.trustedDomains.some(
        (d) => hostname === d || hostname.endsWith(`.${d}`)
      );
      if (isTrusted) continue;

      const isShortener = config.urlShortenerDomains.some(
        (d) => hostname === d || hostname.endsWith(`.${d}`)
      );
      const hasPromoUrlSignal = PROMO_URL_INDICATOR_PATTERN.test(rawUrl);

      if (
        isShortener ||
        hasPromoUrlSignal ||
        promoMatchCount > 0 ||
        hasVendorPitch ||
        (!hasPilgrimageIntent && urls.length >= 2)
      ) {
        hasUnsolicitedPromoUrl = true;
        break;
      }
    }
  }

  if (hasUnsolicitedPromoUrl) {
    score += weights.externalPromotionalUrl;
    reasons.push(REASON_CODES.EXTERNAL_PROMOTIONAL_URL);
  }

  // 4. Unrelated promotional / B2B solicitation context.
  // Triggers when vendor pitch is detected OR promotional phrases are present without genuine
  // pilgrimage intent (or when strong multi-phrase/URL promotional pitch is combined with keyword stuffing).
  // Never penalizes empty or short normal queries merely for omitting a specific keyword.
  if (
    hasVendorPitch ||
    (promoMatchCount > 0 && !hasPilgrimageIntent) ||
    (promoMatchCount >= 2 && hasUnsolicitedPromoUrl)
  ) {
    score += weights.unrelatedPromotionalContext;
    reasons.push(REASON_CODES.UNRELATED_PROMOTIONAL_CONTEXT);
  }

  // 5. Artificial / placeholder phone number (weak indicator only: +1)
  if (isArtificialPhoneNumber(phone)) {
    score += weights.artificialPhone;
    reasons.push(REASON_CODES.ARTIFICIAL_PHONE);
  }

  // 6. Repeated / highly similar message content across recent submissions
  if (options.isRepeatedContent === true) {
    score += weights.repeatedMessageContent;
    reasons.push(REASON_CODES.REPEATED_MESSAGE_CONTENT);
  }

  // 7. Commercial outreach / disposable email pattern (weak indicator only: +1)
  const emailParts = email.toLowerCase().trim().split("@");
  if (emailParts.length === 2) {
    const [localPart, domainPart] = emailParts;
    const isDisposable = config.disposableEmailDomains.includes(domainPart);
    const isCommercialPrefix = config.commercialEmailPrefixes.some(
      (prefix) =>
        localPart === prefix ||
        localPart.startsWith(`${prefix}.`) ||
        localPart.startsWith(`${prefix}_`) ||
        localPart.startsWith(`${prefix}-`)
    );
    if (isDisposable || isCommercialPrefix) {
      score += weights.commercialSenderPattern;
      reasons.push(REASON_CODES.COMMERCIAL_SENDER_PATTERN);
    }
  }

  let classification = CLASSIFICATIONS.NORMAL;
  if (score >= thresholds.spam) {
    classification = CLASSIFICATIONS.SPAM;
  } else if (score >= thresholds.suspicious) {
    classification = CLASSIFICATIONS.SUSPICIOUS;
  }

  return {
    classification,
    score,
    reasons,
    version: SPAM_CLASSIFIER_VERSION
  };
}
