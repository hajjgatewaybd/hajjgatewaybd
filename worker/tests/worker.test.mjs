import test from "node:test";
import assert from "node:assert/strict";
import worker, {
  getTrustedClientIp,
  isValidEmail,
  isValidPhone,
  resetMemoryStateForTests,
  sanitizeFormulaInjection,
  sanitizeInputString,
  validateQueuePayload
} from "../src/index.js";
import {
  CLASSIFICATIONS,
  REASON_CODES,
  classifyEnquiry,
  isArtificialPhoneNumber
} from "../src/spamClassifier.js";

function makeRequest(body, options = {}) {
  const {
    method = "POST",
    path = "/",
    headers = {},
    rawBody = null
  } = options;

  const defaultHeaders = {
    "Content-Type": "application/json",
    Origin: "https://hajjgatewaybd.com",
    "CF-Connecting-IP": options.ip || "203.0.113.10",
    "CF-IPCountry": "BD",
    "CF-Ray": "8test-dac",
    ...headers
  };

  if (options.omitConnectingIp) {
    delete defaultHeaders["CF-Connecting-IP"];
  }

  return new Request(`https://api.hajjgatewaybd.com${path}`, {
    method,
    headers: defaultHeaders,
    body:
      method === "POST"
        ? rawBody !== null
          ? rawBody
          : JSON.stringify(body)
        : undefined
  });
}

function makeBasePayload(overrides = {}) {
  return {
    name: "Abdullah Al Mamun",
    phone: "01711779933",
    email: "abdullah@example.com",
    hajjYear: "2027",
    packageInterest: "standard",
    numPilgrims: 2,
    heardAbout: "Facebook",
    referrerName: "",
    message:
      "Assalamu alaikum, I would like to inquire about the Standard Package for Hajj 2027 for myself and my wife.",
    contactExt: "",
    turnstileToken: "valid-turnstile-token",
    ...overrides
  };
}

function makeValidQueueBody(overrides = {}) {
  return {
    enquiryId: "HG-20261123000000-ABCDEF12",
    name: "Abdullah Al Mamun",
    phone: "01711779933",
    email: "abdullah@example.com",
    hajjYear: "2027",
    packageInterest: "standard",
    numPilgrims: 2,
    heardAbout: "Facebook",
    referrerName: "",
    message: "Assalamu alaikum, inquiring about Hajj 2027.",
    source: "Website Form",
    classification: CLASSIFICATIONS.NORMAL,
    spamScore: 0,
    spamReasons: [],
    classifierVersion: "1.1.0",
    ...overrides
  };
}

function createQueueMessage(body, overrides = {}) {
  const state = {
    id: overrides.id || "msg-1",
    attempts: overrides.attempts ?? 1,
    body,
    acked: false,
    retried: false,
    retryArgs: undefined,
    ack() {
      state.acked = true;
    },
    retry(opts) {
      state.retried = true;
      state.retryArgs = opts;
    }
  };
  return state;
}

function createEnv(overrides = {}) {
  const queued = [];
  const dlq = [];
  return {
    ENVIRONMENT: "production",
    ALLOWED_TURNSTILE_HOSTNAMES: "hajjgatewaybd.com,www.hajjgatewaybd.com",
    EXPECTED_TURNSTILE_ACTION: "hajj_enquiry_submit",
    TURNSTILE_SECRET_KEY: "test-secret-key",
    APPS_SCRIPT_SECRET: "test-apps-script-secret",
    FINGERPRINT_HMAC_KEY: "test-hmac-key-for-deterministic-fingerprints",
    ADMIN_ENQUIRY_SERVICE: {
      async createEnquiry(input) {
        queued.push(input);
        return {
          accepted: true,
          enquiryId: input.enquiryId,
          duplicate: false,
          notificationEventsCreated: input.classification === CLASSIFICATIONS.NORMAL ? 2 :
            input.classification === CLASSIFICATIONS.SUSPICIOUS ? 1 : 0
        };
      }
    },
    ENQUIRY_DLQ: {
      async send(msg) {
        dlq.push(msg);
      }
    },
    _queued: queued,
    _dlq: dlq,
    ...overrides
  };
}

function withMockedFetch(mockFn, fn) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = mockFn;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      globalThis.fetch = originalFetch;
    });
}

function turnstileOkFetch(
  hostname = "hajjgatewaybd.com",
  action = "hajj_enquiry_submit"
) {
  return async (url) => {
    if (String(url).includes("challenges.cloudflare.com/turnstile")) {
      const payload = {
        success: true,
        hostname,
        challenge_ts: new Date().toISOString()
      };
      if (action !== undefined && action !== null) {
        payload.action = action;
      }
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };
}

// ============================================================================
// A. LEGITIMATE ENQUIRY TESTS (1 - 7)
// ============================================================================

test("A1: Genuine Bangladesh enquiry with local phone number", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  await withMockedFetch(turnstileOkFetch(), async () => {
    const res = await worker.fetch(
      makeRequest(makeBasePayload({ phone: "01711-779933" })),
      env
    );
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.success, true);
    assert.match(data.enquiryId, /^HG-[A-F0-9]{32}$/);
    assert.equal(env._queued.length, 1);
    assert.equal(env._queued[0].classification, CLASSIFICATIONS.NORMAL);
    assert.equal(env._queued[0].spamScore, 0);
  });
});

test("Input normalization preserves legitimate leading plus signs while spreadsheet sanitization remains separate", () => {
  assert.equal(sanitizeInputString("+880 1711-779933", 25), "+880 1711-779933");
  assert.equal(sanitizeInputString("-Abdullah", 100), "-Abdullah");
  assert.equal(sanitizeInputString("  +44 20 7946 0921  ", 25), "+44 20 7946 0921");
  assert.equal(sanitizeFormulaInjection("+880 1711-779933"), "'+880 1711-779933");
});

test("A2: Genuine overseas enquiry with international phone number & foreign domain", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  await withMockedFetch(turnstileOkFetch("www.hajjgatewaybd.com"), async () => {
    const res = await worker.fetch(
      makeRequest(
        makeBasePayload({
          name: "Tariq Rahman",
          phone: "+44 7700 900123",
          email: "tariq.rahman@btinternet.co.uk",
          message:
            "Assalamu alaikum, we are a family of 4 travelling from London and Dhaka for Hajj 2028. Please share Premium package details."
        })
      ),
      env
    );
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.success, true);
    assert.equal(env._queued[0].classification, CLASSIFICATIONS.NORMAL);
    assert.equal(env._queued[0].spamScore, 0);
    assert.equal(env._queued[0].phone, "+44 7700 900123");
  });
});

test("A3: Genuine enquiry with undecided package (none) and short message", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  await withMockedFetch(turnstileOkFetch(), async () => {
    const res = await worker.fetch(
      makeRequest(
        makeBasePayload({
          packageInterest: "none",
          hajjYear: "Not Sure Yet",
          message: "Please call me in the evening to discuss options."
        })
      ),
      env
    );
    assert.equal(res.status, 200);
    assert.equal(env._queued[0].classification, CLASSIFICATIONS.NORMAL);
    assert.equal(env._queued[0].spamScore, 0);
  });
});

test("A4: Genuine enquiry with 'Other' as referral source", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  await withMockedFetch(turnstileOkFetch(), async () => {
    const res = await worker.fetch(
      makeRequest(
        makeBasePayload({
          heardAbout: "Other",
          message: "Heard during a masjid seminar. Looking for 2028 arrangements."
        })
      ),
      env
    );
    assert.equal(res.status, 200);
    assert.equal(env._queued[0].classification, CLASSIFICATIONS.NORMAL);
  });
});

test("A5: Genuine enquiry with an ordinary URL included in the message", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  await withMockedFetch(turnstileOkFetch(), async () => {
    const res = await worker.fetch(
      makeRequest(
        makeBasePayload({
          message:
            "Assalamu alaikum, inquiring for Hajj 2027 for 3 family members. Here is our community travel page for reference: https://dhakacommunity.org/pilgrims"
        })
      ),
      env
    );
    assert.equal(res.status, 200);
    assert.equal(env._queued[0].classification, CLASSIFICATIONS.NORMAL);
    assert.equal(env._queued[0].spamScore, 0);
  });
});

test("A6: Genuine enquiry written in Bangla", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  await withMockedFetch(turnstileOkFetch(), async () => {
    const res = await worker.fetch(
      makeRequest(
        makeBasePayload({
          name: "মোহাম্মদ রফিক",
          phone: "+880 1819-223344",
          message:
            "আসসালামু আলাইকুম, আমি ও আমার বাবা-মা ২০২৭ সালে হজ্জ করার জন্য স্ট্যান্ডার্ড প্যাকেজ সম্পর্কে বিস্তারিত জানতে চাই।"
        })
      ),
      env
    );
    assert.equal(res.status, 200);
    assert.equal(env._queued[0].classification, CLASSIFICATIONS.NORMAL);
    assert.equal(env._queued[0].spamScore, 0);
  });
});

test("A7: Genuine enquiry with longer detailed travel/accessibility message", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  await withMockedFetch(turnstileOkFetch(), async () => {
    const res = await worker.fetch(
      makeRequest(
        makeBasePayload({
          numPilgrims: 5,
          packageInterest: "premium",
          message:
            "Assalamu alaikum. We are a group of 5 family members including my elderly mother (74 years old) who needs wheelchair assistance during Tawaf and Sa'i. We prefer a hotel very close to Masjid al-Haram in Makkah and Masjid an-Nabawi in Madinah, with quad room sharing for the women and a separate room for my father and me. Could you advise on medical support and flight options from Dhaka?"
        })
      ),
      env
    );
    assert.equal(res.status, 200);
    assert.equal(env._queued[0].classification, CLASSIFICATIONS.NORMAL);
    assert.equal(env._queued[0].spamScore, 0);
  });
});

// ============================================================================
// B. SPAM CLASSIFICATION TESTS (1 - 8)
// ============================================================================

test("B1: Tourist Sun directory/catalog regression test case classified as SPAM", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  await withMockedFetch(turnstileOkFetch(), async () => {
    const res = await worker.fetch(
      makeRequest(
        makeBasePayload({
          name: "Tourist Sun",
          phone: "+1 555 0142",
          email: "directory@touristsun.com",
          packageInterest: "none",
          heardAbout: "Other",
          message:
            "Hello, we listed your agency on the Tourist Sun travel directory. Use this quick registration link to claim your free listing and complete catalog registration: https://touristsun.com/catalog/register?ref=free"
        })
      ),
      env
    );
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.success, true);
    assert.equal(env._queued.length, 1);
    assert.equal(env._queued[0].classification, CLASSIFICATIONS.SPAM);
    assert.ok(env._queued[0].spamScore >= 6);
    assert.ok(env._queued[0].spamReasons.includes(REASON_CODES.PROMOTIONAL_PHRASE));
    assert.ok(env._queued[0].spamReasons.includes(REASON_CODES.EXTERNAL_PROMOTIONAL_URL));
    assert.ok(env._queued[0].spamReasons.includes(REASON_CODES.UNRELATED_PROMOTIONAL_CONTEXT));
  });
});

test("B2: Unsolicited directory/catalog listing advertisement", async () => {
  const result = classifyEnquiry({
    name: "Global Listings",
    phone: "+44 20 7946 0192",
    email: "listings@globalbizdir.net",
    message:
      "We added your company to our online business directory. Claim your free listing today to boost your brand visibility."
  });
  assert.equal(result.classification, CLASSIFICATIONS.SPAM);
  assert.ok(result.score >= 6);
});

test("B3: Generic SEO or website promotion (even mentioning Hajj agency)", async () => {
  const result = classifyEnquiry({
    name: "RankBoost Agency",
    phone: "+91 98201 12345",
    email: "seo@rankboost.io",
    message:
      "We help Hajj agencies rank #1 on Google with our SEO service and quality backlinks to increase website traffic. Reply for pricing."
  });
  assert.equal(result.classification, CLASSIFICATIONS.SPAM);
  assert.ok(result.score >= 6);
  assert.ok(result.reasons.includes(REASON_CODES.UNRELATED_PROMOTIONAL_CONTEXT));
});

test("B4: Promotional message containing an external registration URL", async () => {
  const result = classifyEnquiry({
    name: "Partner Portal",
    phone: "+1 312 555 0199",
    email: "outreach@partnerportal.biz",
    message:
      "Register your agency on our platform using this quick registration link: https://partnerportal.biz/register?utm_source=email"
  });
  assert.equal(result.classification, CLASSIFICATIONS.SPAM);
  assert.ok(result.reasons.includes(REASON_CODES.EXTERNAL_PROMOTIONAL_URL));
});

test("B5: Repeated promotional submissions with slightly modified names/emails", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  await withMockedFetch(turnstileOkFetch(), async () => {
    const firstRes = await worker.fetch(
      makeRequest(
        makeBasePayload({
          name: "Mark One",
          email: "mark1@promo-agency.com",
          phone: "+1 212 555 0181",
          message:
            "Get guaranteed leads and digital marketing service for your agency via https://promo-agency.com/offer"
        }),
        { ip: "198.51.100.10" }
      ),
      env
    );
    assert.equal(firstRes.status, 200);

    const secondRes = await worker.fetch(
      makeRequest(
        makeBasePayload({
          name: "Mark Two",
          email: "mark2@promo-agency.com",
          phone: "+1 212 555 0182",
          message:
            "Get guaranteed leads and digital marketing service for your agency via https://promo-agency.com/offer?v=2"
        }),
        { ip: "198.51.100.11" }
      ),
      env
    );
    assert.equal(secondRes.status, 200);
    assert.equal(env._queued.length, 2);
    assert.ok(
      env._queued[1].spamReasons.includes(REASON_CODES.REPEATED_MESSAGE_CONTENT)
    );
    assert.equal(env._queued[1].classification, CLASSIFICATIONS.SPAM);
  });
});

test("B6: Sequential / artificial phone number acts as weak indicator (+1), never conclusive SPAM", async () => {
  assert.equal(isArtificialPhoneNumber("0000000000"), true);
  assert.equal(isArtificialPhoneNumber("0123456789"), true);
  assert.equal(isArtificialPhoneNumber("+966 50 123 4567"), true);
  assert.equal(isArtificialPhoneNumber("01711779933"), false);
  assert.equal(isArtificialPhoneNumber("+966 50 482 9134"), false);

  const soloSequential = classifyEnquiry({
    name: "Tariq Overseas",
    phone: "+966 50 123 4567",
    email: "tariq@example.com",
    message: "Please contact me by email about 2028 arrangements."
  });
  assert.equal(soloSequential.score, 1);
  assert.equal(soloSequential.classification, CLASSIFICATIONS.NORMAL);
  assert.deepEqual(soloSequential.reasons, [REASON_CODES.ARTIFICIAL_PHONE]);

  // Combined weak + medium indicators -> SUSPICIOUS (score 3..5)
  const suspiciousCase = classifyEnquiry({
    name: "Vendor Inquiry",
    phone: "0000000000",
    email: "pilgrim@example.com",
    message:
      "Please review this link for 2027 group arrangements: https://partner-offer.example/register"
  });
  assert.equal(suspiciousCase.classification, CLASSIFICATIONS.SUSPICIOUS);
  assert.ok(suspiciousCase.score >= 3 && suspiciousCase.score < 6);
});

test("B7: Multiple combined indicators classify as SPAM", async () => {
  const combined = classifyEnquiry({
    name: "Promo Bot",
    phone: "1234567890",
    email: "marketing@mailinator.com",
    message:
      "Boost your business with our advertising opportunity and quick registration link: https://bit.ly/3promo"
  });
  assert.equal(combined.classification, CLASSIFICATIONS.SPAM);
  assert.ok(combined.score >= 8);
});

test("B8: Commercial keyword-stuffing with generic terms (package/registration/hotel/2027/hajj) cannot evade SPAM", async () => {
  const stuffedGeneric = classifyEnquiry({
    name: "Hotel Directory Promo",
    phone: "+1 312 555 0144",
    email: "outreach@hotelpromo.biz",
    message:
      "Get a free listing for your hotel package and registration for 2027 on our travel directory: https://hotelpromo.biz/register?utm_source=form"
  });
  assert.equal(stuffedGeneric.classification, CLASSIFICATIONS.SPAM);
  assert.ok(stuffedGeneric.reasons.includes(REASON_CODES.UNRELATED_PROMOTIONAL_CONTEXT));
  assert.ok(stuffedGeneric.reasons.includes(REASON_CODES.PROMOTIONAL_PHRASE));

  const stuffedHajjVendor = classifyEnquiry({
    name: "Biz Growth",
    phone: "+1 415 555 0190",
    email: "promo@bizgrowth.io",
    message:
      "We listed your Hajj company in our web directory! Claim your free listing and SEO package with this quick registration link: https://bizgrowth.io/claim"
  });
  assert.equal(stuffedHajjVendor.classification, CLASSIFICATIONS.SPAM);
  assert.ok(stuffedHajjVendor.reasons.includes(REASON_CODES.UNRELATED_PROMOTIONAL_CONTEXT));
  assert.ok(stuffedHajjVendor.score >= 10);
});

// ============================================================================
// C. SECURITY, TURNSTILE, RELIABILITY & QUEUE CONSUMER TESTS (1 - 22)
// ============================================================================

test("C1: Missing Turnstile token is rejected with 403", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  const res = await worker.fetch(
    makeRequest(makeBasePayload({ turnstileToken: "" })),
    env
  );
  assert.equal(res.status, 403);
  assert.equal(env._queued.length, 0);
});

test("C2: Invalid Turnstile token is rejected with 403", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  await withMockedFetch(async () => {
    return new Response(
      JSON.stringify({ success: false, "error-codes": ["invalid-input-response"] }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }, async () => {
    const res = await worker.fetch(makeRequest(makeBasePayload()), env);
    assert.equal(res.status, 403);
    assert.equal(env._queued.length, 0);
  });
});

test("C3: Expired token, hostname mismatch & Turnstile action mismatch are rejected with 403; dev bypass only under explicit dev config", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  await withMockedFetch(async () => {
    return new Response(
      JSON.stringify({ success: false, "error-codes": ["timeout-or-duplicate"] }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }, async () => {
    const res = await worker.fetch(makeRequest(makeBasePayload()), env);
    assert.equal(res.status, 403);
  });

  // Hostname mismatch -> 403
  await withMockedFetch(turnstileOkFetch("evil-phish.example"), async () => {
    const res = await worker.fetch(makeRequest(makeBasePayload()), env);
    assert.equal(res.status, 403);
    assert.equal(env._queued.length, 0);
  });

  // Wrong action -> 403
  await withMockedFetch(turnstileOkFetch("hajjgatewaybd.com", "different_widget_action"), async () => {
    const res = await worker.fetch(makeRequest(makeBasePayload()), env);
    const body = await res.json();
    assert.equal(res.status, 403);
    assert.match(body.error, /action mismatch/i);
    assert.equal(env._queued.length, 0);
  });

  // Missing action -> 403
  await withMockedFetch(turnstileOkFetch("hajjgatewaybd.com", null), async () => {
    const res = await worker.fetch(makeRequest(makeBasePayload()), env);
    assert.equal(res.status, 403);
    assert.equal(env._queued.length, 0);
  });

  // Explicit bypass flag MUST NOT work in production when secret is missing
  const prodBypassAttemptEnv = createEnv({
    ENVIRONMENT: "production",
    ALLOW_DEV_TURNSTILE_BYPASS: "true",
    TURNSTILE_SECRET_KEY: ""
  });
  const prodRes = await worker.fetch(makeRequest(makeBasePayload()), prodBypassAttemptEnv);
  assert.equal(prodRes.status, 503);

  // Explicit development-only bypass works only when both flags are set and secret absent
  resetMemoryStateForTests();
  const devBypassEnv = createEnv({
    ENVIRONMENT: "development",
    ALLOW_DEV_TURNSTILE_BYPASS: "true",
    TURNSTILE_SECRET_KEY: ""
  });
  const devRes = await worker.fetch(makeRequest(makeBasePayload()), devBypassEnv);
  assert.equal(devRes.status, 200);
  assert.equal(devBypassEnv._queued.length, 1);
});

test("C4: Missing production Turnstile secret fails closed with 503", async () => {
  resetMemoryStateForTests();
  const env = createEnv({ TURNSTILE_SECRET_KEY: "" });

  const res = await worker.fetch(makeRequest(makeBasePayload()), env);
  const body = await res.json();
  assert.equal(res.status, 503);
  assert.equal(body.success, false);
  assert.ok(!JSON.stringify(body).includes("TURNSTILE_SECRET_KEY"));
  assert.equal(env._queued.length, 0);
});

test("C5: Turnstile verification service failure returns 503 safely", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  await withMockedFetch(async () => {
    throw new Error("Upstream network error");
  }, async () => {
    const res = await worker.fetch(makeRequest(makeBasePayload()), env);
    assert.equal(res.status, 503);
    assert.equal(env._queued.length, 0);
  });
});

test("C6: Honeypot field populated is rejected without disclosing mechanism", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  await withMockedFetch(turnstileOkFetch(), async () => {
    const res = await worker.fetch(
      makeRequest(makeBasePayload({ contactExt: "https://bot-filled.example" })),
      env
    );
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.success, false);
    assert.ok(!body.error.toLowerCase().includes("honeypot"));
    assert.equal(env._queued.length, 0);
  });
});

test("C7: Rapid identical submissions trigger 409, while updated package/message succeeds", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  await withMockedFetch(turnstileOkFetch(), async () => {
    const payload = makeBasePayload();
    const res1 = await worker.fetch(makeRequest(payload), env);
    assert.equal(res1.status, 200);

    // Exact same submission immediately after -> 409
    const res2 = await worker.fetch(makeRequest(payload), env);
    assert.equal(res2.status, 409);

    // Pilgrim updates package selection -> allowed (not falsely blocked!)
    const updatedRes = await worker.fetch(
      makeRequest(makeBasePayload({ packageInterest: "premium" })),
      env
    );
    assert.equal(updatedRes.status, 200);
    assert.equal(env._queued.length, 2);
  });
});

test("C8: Rate-limit threshold exceeded (isolate fallback & RATE_LIMITER binding) & trusted IP", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  // Spoofed X-Forwarded-For without CF-Connecting-IP must NOT be trusted in prod
  const noCfReq = makeRequest(makeBasePayload(), {
    omitConnectingIp: true,
    headers: { "X-Forwarded-For": "1.2.3.4" }
  });
  assert.equal(getTrustedClientIp(noCfReq, "production"), "unknown");

  await withMockedFetch(turnstileOkFetch(), async () => {
    for (let i = 0; i < 5; i++) {
      const res = await worker.fetch(
        makeRequest(makeBasePayload({ email: `user${i}@example.com` }), {
          ip: "203.0.113.55"
        }),
        env
      );
      assert.equal(res.status, 200);
    }

    const blocked = await worker.fetch(
      makeRequest(makeBasePayload({ email: "user6@example.com" }), {
        ip: "203.0.113.55"
      }),
      env
    );
    assert.equal(blocked.status, 429);
  });

  // RATE_LIMITER binding enforcement
  resetMemoryStateForTests();
  const bindingEnv = createEnv({
    RATE_LIMITER: {
      async limit() {
        return { success: false };
      }
    }
  });
  const bindingBlocked = await worker.fetch(makeRequest(makeBasePayload()), bindingEnv);
  assert.equal(bindingBlocked.status, 429);
});

test("C9: Malformed JSON returns 400", async () => {
  resetMemoryStateForTests();
  const env = createEnv();
  const res = await worker.fetch(
    makeRequest(null, { rawBody: "{bad json" }),
    env
  );
  assert.equal(res.status, 400);
});

test("C10: Invalid field types & non-digit phone strings return 400", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  assert.equal(isValidPhone("------"), false);
  assert.equal(isValidPhone("123   "), false);
  assert.equal(isValidPhone("+880 1711-779933"), true);
  assert.equal(isValidPhone("+44 20 7946 0921"), true);
  assert.equal(isValidEmail("valid.user+hajj@gmail.com"), true);

  await withMockedFetch(turnstileOkFetch(), async () => {
    const res = await worker.fetch(
      makeRequest(
        makeBasePayload({
          phone: "------",
          numPilgrims: 1.5,
          heardAbout: "InvalidSource"
        })
      ),
      env
    );
    const data = await res.json();
    assert.equal(res.status, 400);
    assert.ok(data.details.length >= 3);
  });
});

test("C11: Oversized payload (>32KB) returns 413", async () => {
  resetMemoryStateForTests();
  const env = createEnv();
  const huge = JSON.stringify({ name: "A".repeat(34000) });
  const res = await worker.fetch(makeRequest(null, { rawBody: huge }), env);
  assert.equal(res.status, 413);
});

test("C12: Invalid endpoint and HTTP method return 404 / 405", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  const res404 = await worker.fetch(
    makeRequest(null, { method: "GET", path: "/wp-json/wp/v2/users" }),
    env
  );
  assert.equal(res404.status, 404);

  const res405 = await worker.fetch(
    makeRequest(null, { method: "GET", path: "/" }),
    env
  );
  assert.equal(res405.status, 405);
});

test("C13: Forged frontend spam classification is ignored; server classification is authoritative", async () => {
  resetMemoryStateForTests();
  const env = createEnv();

  await withMockedFetch(turnstileOkFetch(), async () => {
    const res = await worker.fetch(
      makeRequest(
        makeBasePayload({
          classification: "NORMAL",
          spamScore: 0,
          spamReasons: [],
          message:
            "We listed your agency on our business directory! Claim your free listing with this quick registration link: https://dir-promo.example/register"
        })
      ),
      env
    );
    assert.equal(res.status, 200);
    assert.equal(env._queued[0].classification, CLASSIFICATIONS.SPAM);
    assert.ok(env._queued[0].spamScore >= 6);
  });
});

test("C14: Missing Admin Worker Service Binding fails with HTTP 503 (never returns 200)", async () => {
  resetMemoryStateForTests();
  const env = createEnv({ ADMIN_ENQUIRY_SERVICE: undefined });

  await withMockedFetch(turnstileOkFetch(), async () => {
    const res = await worker.fetch(makeRequest(makeBasePayload()), env);
    const data = await res.json();
    assert.equal(res.status, 503);
    assert.equal(data.success, false);
  });
});

test("C15: Ambiguous Admin Worker RPC failure is safely retried with the same idempotency key", async () => {
  resetMemoryStateForTests();
  const acceptedByD1 = [];
  let firstCall = true;
  const env = createEnv({
    ADMIN_ENQUIRY_SERVICE: {
      async createEnquiry(input) {
        if (firstCall) {
          firstCall = false;
          acceptedByD1.push(input);
          throw new Error("RPC response timeout after commit");
        }
        assert.equal(input.enquiryId, acceptedByD1[0].enquiryId);
        assert.deepEqual(input, acceptedByD1[0]);
        return { accepted: true, enquiryId: input.enquiryId, duplicate: true, notificationEventsCreated: 2 };
      }
    },
    _queued: acceptedByD1
  });

  const payload = makeBasePayload();
  await withMockedFetch(turnstileOkFetch(), async () => {
    const failedRes = await worker.fetch(makeRequest(payload), env);
    const failedBody = await failedRes.json();
    assert.equal(failedRes.status, 500);
    assert.equal(failedBody.success, false);
    assert.equal(acceptedByD1.length, 1);

    const retryRes = await worker.fetch(makeRequest(payload), env);
    const retryBody = await retryRes.json();
    assert.equal(retryRes.status, 200);
    assert.equal(retryBody.success, true);
    assert.equal(retryBody.enquiryId, acceptedByD1[0].enquiryId);
    assert.equal(acceptedByD1.length, 1);

    const dupRes = await worker.fetch(makeRequest(payload), env);
    assert.equal(dupRes.status, 409);
  });
});

test("C16: Queue consumer rejects invalid/incomplete payloads to DLQ without calling Apps Script, and sanitizes valid payloads", async () => {
  const invalidPayloads = [
    makeValidQueueBody({ hajjYear: "2035" }),
    makeValidQueueBody({ packageInterest: "vip-gold" }),
    makeValidQueueBody({ numPilgrims: 99 }),
    makeValidQueueBody({ message: "x".repeat(2001) }),
    makeValidQueueBody({ classification: "INVALID_FORGED" }),
    makeValidQueueBody({ spamScore: "not-a-number" }),
    makeValidQueueBody({ spamReasons: "not-an-array" })
  ];

  for (const invalid of invalidPayloads) {
    assert.equal(validateQueuePayload(invalid).valid, false);
  }

  const env = createEnv();
  let appsScriptCalls = 0;
  const badMessages = invalidPayloads.map((body, idx) =>
    createQueueMessage(body, { id: `bad-${idx}` })
  );

  await withMockedFetch(async () => {
    appsScriptCalls++;
    return new Response(JSON.stringify({ status: "success" }), { status: 200 });
  }, async () => {
    await worker.queue({ messages: badMessages }, env);
  });

  assert.equal(appsScriptCalls, 0);
  assert.equal(env._dlq.length, invalidPayloads.length);
  assert.ok(badMessages.every((m) => m.acked === true && m.retried === false));
  assert.equal(env._dlq[0].failureReason, "invalid_queue_payload");

  // Valid queue payload with formula injection attempt -> forwarded safely with secret
  const env2 = createEnv();
  let capturedFormBody = null;
  const validMsg = createQueueMessage(
    makeValidQueueBody({ name: "=cmd|' /C calc'!A0" }),
    { id: "msg-formula" }
  );

  await withMockedFetch(async (_url, init) => {
    capturedFormBody = new URLSearchParams(init.body);
    return new Response(JSON.stringify({ status: "success" }), { status: 200 });
  }, async () => {
    await worker.queue({ messages: [validMsg] }, env2);
  });

  assert.equal(validMsg.acked, true);
  assert.equal(capturedFormBody.get("name"), "'=cmd|' /C calc'!A0");
  assert.equal(capturedFormBody.get("token"), "test-apps-script-secret");
  assert.equal(sanitizeFormulaInjection("+SUM(1,2)"), "'+SUM(1,2)");
});

test("C17: Missing APPS_SCRIPT_SECRET fails safely and retries (never sends unauthenticated request)", async () => {
  const env = createEnv({ APPS_SCRIPT_SECRET: "" });
  let fetchCalled = false;

  const msgAttempt1 = createQueueMessage(makeValidQueueBody(), {
    id: "msg-no-secret-1",
    attempts: 1
  });
  const msgAttempt5 = createQueueMessage(makeValidQueueBody(), {
    id: "msg-no-secret-5",
    attempts: 5
  });

  await withMockedFetch(async () => {
    fetchCalled = true;
    return new Response(JSON.stringify({ status: "success" }), { status: 200 });
  }, async () => {
    await worker.queue({ messages: [msgAttempt1, msgAttempt5] }, env);
  });

  assert.equal(fetchCalled, false);
  assert.equal(msgAttempt1.acked, false);
  assert.equal(msgAttempt1.retried, true);
  assert.ok(msgAttempt1.retryArgs?.delaySeconds >= 15);

  assert.equal(msgAttempt5.acked, true);
  assert.equal(env._dlq.length, 1);
  assert.equal(env._dlq[0].failureReason, "apps_script_secret_missing");
});

test("C18: Queue retry backoff on HTTP 500, recoverable DLQ at attempt 5, and DLQ fallback retry", async () => {
  const env = createEnv();

  await withMockedFetch(async () => {
    return new Response("Server Error", { status: 500 });
  }, async () => {
    const msgAttempt2 = createQueueMessage(
      makeValidQueueBody({ enquiryId: "HG-20261123000000-RETRY123" }),
      { id: "msg-retry-2", attempts: 2 }
    );
    await worker.queue({ messages: [msgAttempt2] }, env);
    assert.equal(msgAttempt2.acked, false);
    assert.equal(msgAttempt2.retried, true);
    assert.equal(msgAttempt2.retryArgs.delaySeconds, 30);
    assert.equal(env._dlq.length, 0);

    const msgAttempt5 = createQueueMessage(
      makeValidQueueBody({ enquiryId: "HG-20261123000000-POISON12" }),
      { id: "msg-poison-5", attempts: 5 }
    );
    await worker.queue({ messages: [msgAttempt5] }, env);
    assert.equal(msgAttempt5.acked, true);
    assert.equal(env._dlq.length, 1);
    assert.equal(env._dlq[0].enquiryId, "HG-20261123000000-POISON12");
    assert.equal(env._dlq[0].failureReason, "apps_script_http_error");

    // If ENQUIRY_DLQ fails to send, message must NOT be silently acked; it must call retry()
    const brokenDlqEnv = createEnv({
      ENQUIRY_DLQ: {
        async send() {
          throw new Error("DLQ unavailable");
        }
      }
    });
    const msgBrokenDlq = createQueueMessage(
      makeValidQueueBody({ enquiryId: "HG-20261123000000-DLQFAIL1" }),
      { id: "msg-dlq-fail", attempts: 5 }
    );
    await worker.queue({ messages: [msgBrokenDlq] }, brokenDlqEnv);
    assert.equal(msgBrokenDlq.acked, false);
    assert.equal(msgBrokenDlq.retried, true);
  });
});

test("C19: Apps Script authentication failure (401/403 or auth JSON error) triggers retry & DLQ", async () => {
  const env = createEnv();

  await withMockedFetch(async () => {
    return new Response("Forbidden", { status: 403 });
  }, async () => {
    const msg1 = createQueueMessage(makeValidQueueBody(), { id: "msg-auth-1", attempts: 1 });
    const msg5 = createQueueMessage(makeValidQueueBody(), { id: "msg-auth-5", attempts: 5 });
    await worker.queue({ messages: [msg1, msg5] }, env);

    assert.equal(msg1.retried, true);
    assert.equal(msg1.acked, false);
    assert.equal(msg5.acked, true);
    assert.equal(env._dlq[0].failureReason, "apps_script_auth_error");
  });

  // Also cover HTTP 200 with JSON { status: "error", message: "Unauthorized token" }
  const env2 = createEnv();
  await withMockedFetch(async () => {
    return new Response(JSON.stringify({ status: "error", message: "Unauthorized token" }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  }, async () => {
    const msg5 = createQueueMessage(makeValidQueueBody(), { id: "msg-auth-json", attempts: 5 });
    await worker.queue({ messages: [msg5] }, env2);
    assert.equal(msg5.acked, true);
    assert.equal(env2._dlq[0].failureReason, "apps_script_auth_error");
  });
});

test("C20: Apps Script malformed JSON response fails safely and triggers retry / DLQ", async () => {
  const env = createEnv();

  await withMockedFetch(async () => {
    return new Response("<html>Sign in to Google</html>", {
      status: 200,
      headers: { "Content-Type": "text/html" }
    });
  }, async () => {
    const msg1 = createQueueMessage(makeValidQueueBody(), { id: "msg-html-1", attempts: 1 });
    const msg5 = createQueueMessage(makeValidQueueBody(), { id: "msg-html-5", attempts: 5 });
    await worker.queue({ messages: [msg1, msg5] }, env);

    assert.equal(msg1.retried, true);
    assert.equal(msg1.acked, false);
    assert.equal(msg5.acked, true);
    assert.equal(env._dlq[0].failureReason, "apps_script_malformed_json");
  });
});

test("C21: Mixed batch isolation allows valid messages to succeed when another message fails", async () => {
  const env = createEnv();

  const badSchemaMsg = createQueueMessage(
    makeValidQueueBody({ enquiryId: "HG-20261123000000-BAD00001", hajjYear: "1999" }),
    { id: "batch-bad-schema", attempts: 1 }
  );
  const validMsg1 = createQueueMessage(
    makeValidQueueBody({ enquiryId: "HG-20261123000000-GOOD0001" }),
    { id: "batch-good-1", attempts: 1 }
  );
  const upstreamFailMsg = createQueueMessage(
    makeValidQueueBody({ enquiryId: "HG-20261123000000-FAIL0001" }),
    { id: "batch-fail-1", attempts: 2 }
  );
  const validMsg2 = createQueueMessage(
    makeValidQueueBody({ enquiryId: "HG-20261123000000-GOOD0002" }),
    { id: "batch-good-2", attempts: 1 }
  );

  await withMockedFetch(async (_url, init) => {
    const params = new URLSearchParams(init.body);
    if (params.get("enquiryId") === "HG-20261123000000-FAIL0001") {
      return new Response("Temporary upstream outage", { status: 503 });
    }
    return new Response(JSON.stringify({ status: "success" }), { status: 200 });
  }, async () => {
    await worker.queue(
      { messages: [badSchemaMsg, validMsg1, upstreamFailMsg, validMsg2] },
      env
    );
  });

  // Invalid schema message routed to DLQ & acked
  assert.equal(badSchemaMsg.acked, true);
  assert.equal(env._dlq.length, 1);
  assert.equal(env._dlq[0].enquiryId, "HG-20261123000000-BAD00001");

  // Upstream failing message retried independently
  assert.equal(upstreamFailMsg.acked, false);
  assert.equal(upstreamFailMsg.retried, true);

  // Both valid messages succeeded independently and were acknowledged
  assert.equal(validMsg1.acked, true);
  assert.equal(validMsg1.retried, false);
  assert.equal(validMsg2.acked, true);
  assert.equal(validMsg2.retried, false);
});

test("C22: Keyed HMAC fingerprinting handles empty key fallback cleanly & remains bounded", async () => {
  resetMemoryStateForTests();
  // Even without FINGERPRINT_HMAC_KEY, ephemeral CSPRNG key is used cleanly for both replay & similarity
  const env = createEnv({ FINGERPRINT_HMAC_KEY: "" });

  await withMockedFetch(turnstileOkFetch(), async () => {
    const res1 = await worker.fetch(makeRequest(makeBasePayload()), env);
    assert.equal(res1.status, 200);

    const resDup = await worker.fetch(makeRequest(makeBasePayload()), env);
    assert.equal(resDup.status, 409);
  });
});
