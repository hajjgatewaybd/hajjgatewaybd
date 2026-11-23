import test from "node:test";
import assert from "node:assert/strict";
import worker, {
  isValidEmail,
  isValidPhone,
  resetMemoryStateForTests,
  sanitizeFormulaInjection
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

function createEnv(overrides = {}) {
  const queued = [];
  return {
    ENVIRONMENT: "production",
    ALLOWED_TURNSTILE_HOSTNAMES: "hajjgatewaybd.com,www.hajjgatewaybd.com",
    TURNSTILE_SECRET_KEY: "test-secret-key",
    APPS_SCRIPT_SECRET: "test-apps-script-secret",
    ENQUIRY_QUEUE: {
      async send(msg) {
        queued.push(msg);
      }
    },
    _queued: queued,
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

function turnstileOkFetch(hostname = "hajjgatewaybd.com") {
  return async (url) => {
    if (String(url).includes("challenges.cloudflare.com/turnstile")) {
      return new Response(
        JSON.stringify({
          success: true,
          hostname,
          challenge_ts: new Date().toISOString()
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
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
    assert.match(data.enquiryId, /^HG-\d{14}-[A-Z0-9]{8}$/);
    assert.equal(env._queued.length, 1);
    assert.equal(env._queued[0].classification, CLASSIFICATIONS.NORMAL);
    assert.equal(env._queued[0].spamScore, 0);
  });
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
// B. SPAM CLASSIFICATION TESTS (1 - 7)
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

test("B6: Clearly artificial placeholder phone number acts as weak indicator, not solo SPAM", async () => {
  assert.equal(isArtificialPhoneNumber("0000000000"), true);
  assert.equal(isArtificialPhoneNumber("0123456789"), true);
  assert.equal(isArtificialPhoneNumber("+966 50 123 4567"), true);
  assert.equal(isArtificialPhoneNumber("01711779933"), false);
  assert.equal(isArtificialPhoneNumber("+966 50 482 9134"), false);

  const soloArtificial = classifyEnquiry({
    name: "Test Pilgrim",
    phone: "0000000000",
    email: "pilgrim@example.com",
    message: "Please contact me by email about 2028."
  });
  assert.equal(soloArtificial.score, 1);
  assert.equal(soloArtificial.classification, CLASSIFICATIONS.NORMAL);
  assert.deepEqual(soloArtificial.reasons, [REASON_CODES.ARTIFICIAL_PHONE]);

  // Combined weak + medium indicators -> SUSPICIOUS (score 3..5)
  const suspiciousCase = classifyEnquiry({
    name: "Vendor Inquiry",
    phone: "0000000000",
    email: "pilgrim@example.com",
    message: "Please review this partner link for 2027 Hajj package: https://partner-offer.example/register"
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

// ============================================================================
// C. SECURITY TESTS (1 - 15)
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

test("C3: Expired or reused Turnstile token & hostname mismatch are rejected with 403", async () => {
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

  await withMockedFetch(turnstileOkFetch("evil-phish.example"), async () => {
    const res = await worker.fetch(makeRequest(makeBasePayload()), env);
    assert.equal(res.status, 403);
    assert.equal(env._queued.length, 0);
  });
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
  // Verify helper resolves "unknown" in prod when CF-Connecting-IP missing
  const { getTrustedClientIp } = await import("../src/index.js");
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

test("C14: Queue message with missing or malformed classification fields is handled gracefully", async () => {
  const env = createEnv();
  let capturedFormBody = null;
  let acked = false;

  await withMockedFetch(async (url, init) => {
    capturedFormBody = new URLSearchParams(init.body);
    return new Response(JSON.stringify({ status: "success" }), { status: 200 });
  }, async () => {
    await worker.queue(
      {
        messages: [
          {
            id: "msg-legacy",
            attempts: 1,
            body: {
              enquiryId: "HG-20261123000000-ABCDEF12",
              name: "=cmd|' /C calc'!A0",
              phone: "01711779933",
              email: "pilgrim@example.com",
              hajjYear: "2027",
              packageInterest: "standard",
              numPilgrims: 2,
              classification: "INVALID_FORGED",
              spamScore: "not-a-number",
              spamReasons: 12345
            },
            ack() {
              acked = true;
            }
          }
        ]
      },
      env
    );
  });

  assert.equal(acked, true);
  assert.equal(capturedFormBody.get("classification"), CLASSIFICATIONS.NORMAL);
  assert.equal(capturedFormBody.get("spamScore"), "0");
  assert.equal(capturedFormBody.get("spamReasons"), "");
  // Verify formula injection defense remains intact
  assert.equal(capturedFormBody.get("name"), "'=cmd|' /C calc'!A0");
  assert.equal(sanitizeFormulaInjection("+SUM(1,2)"), "'+SUM(1,2)");
});

test("C15: Queue retry on upstream failure & poison drop at attempt 5", async () => {
  const env = createEnv();

  await withMockedFetch(async () => {
    return new Response("Server Error", { status: 500 });
  }, async () => {
    let acked1 = false;
    await assert.rejects(
      worker.queue(
        {
          messages: [
            {
              id: "msg-retry",
              attempts: 2,
              body: {
                enquiryId: "HG-20261123000000-RETRY123",
                name: "Test User",
                phone: "01711779933",
                email: "user@example.com"
              },
              ack() {
                acked1 = true;
              }
            }
          ]
        },
        env
      )
    );
    assert.equal(acked1, false);

    let acked5 = false;
    await worker.queue(
      {
        messages: [
          {
            id: "msg-poison",
            attempts: 5,
            body: {
              enquiryId: "HG-20261123000000-POISON12",
              name: "Test User",
              phone: "01711779933",
              email: "user@example.com"
            },
            ack() {
              acked5 = true;
            }
          }
        ]
      },
      env
    );
    assert.equal(acked5, true);
  });
});
