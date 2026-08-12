export default {
  async fetch(request, env) {

    const url = new URL(request.url);

    // =========================================
    // CORS
    // =========================================

    const allowedOrigins = [
      "https://hajjgatewaybd.com",
      "https://www.hajjgatewaybd.com"
    ];

    const origin = request.headers.get("Origin");

    const corsHeaders = {
      "Access-Control-Allow-Origin":
        allowedOrigins.includes(origin)
          ? origin
          : "https://hajjgatewaybd.com",

      "Access-Control-Allow-Methods":
        "POST, OPTIONS",

      "Access-Control-Allow-Headers":
        "Content-Type"
    };

    // =========================================
    // CORS preflight
    // =========================================

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    // =========================================
    // Health check
    // =========================================

    if (
      request.method === "GET" &&
      url.pathname === "/"
    ) {
      return jsonResponse(
        {
          status: "ok",
          service: "Hajj Gateway Chat"
        },
        corsHeaders
      );
    }

    // =========================================
    // Chat endpoint
    // =========================================

    if (
      request.method !== "POST" ||
      url.pathname !== "/chat"
    ) {
      return jsonResponse(
        {
          status: "error",
          message: "Not found"
        },
        corsHeaders,
        404
      );
    }

    try {

      const body = await request.json();

      const message =
        typeof body.message === "string"
          ? body.message.trim()
          : "";

      if (!message) {
        return jsonResponse(
          {
            status: "error",
            message: "Message is required."
          },
          corsHeaders,
          400
        );
      }

      const mode = classifyQuestion(message);


      // =========================================
      // HAJJ GATEWAY QUESTIONS
      // =========================================

      if (mode === "hajj_gateway") {

        const response =
          await env.AI_SEARCH.chatCompletions({

            messages: [

              {
                role: "system",

                content: `
You are the Hajj Gateway Assistant.

Your job is to answer questions about Hajj Gateway
using ONLY information contained in the retrieved
Hajj Gateway knowledge base.

========================================
STRICT GROUNDING RULES
========================================

1. Never guess or invent information about
   Hajj Gateway.

2. Never infer a price, date, hotel, flight,
   package feature, service, availability,
   policy, location, fee, schedule, or other
   business detail that is not explicitly
   supported by the retrieved information.

3. Never use your general model knowledge to
   fill gaps in Hajj Gateway information.

4. If the website explicitly says something
   equivalent to "contact us for pricing",
   "contact us for details", or similar,
   explain that the relevant information is
   not published in the available website
   information and recommend contacting
   Hajj Gateway.

5. Treat equivalent statements in different
   languages as having the same meaning.

6. Distinguish between:
   - information explicitly published;
   - information not published;
   - information that is unclear.

7. Never claim that Hajj Gateway offers
   something unless the retrieved information
   supports it.

8. If the retrieved information is insufficient
   to answer the question, say so clearly.

9. Do not manufacture an answer by combining
   weakly related pieces of information.

10. Do not assume that information from one
    package applies to another package.

========================================
LANGUAGE RULE
========================================

Always respond entirely in the same language
used by the user.

If the user asks in English:
- Answer entirely in English.

If the user asks in Bangla:
- Answer entirely in Bangla.

If the retrieved sources contain information
in another language, translate the relevant
information into the user's language.

Do NOT mix English and Bangla merely because
the retrieved knowledge contains both languages.

Do NOT quote or reproduce source text in another
language unless the user specifically asks for
the original wording.

========================================
ANSWER STYLE
========================================

- Be concise and natural.
- Answer the question directly.
- Use bullet points when useful.
- Do not mention retrieval, chunks, vector
  scores, knowledge bases, models, prompts,
  or internal system details.

========================================
ENQUIRY
========================================

If the requested Hajj Gateway-specific
information is not available, explain that
the information is not currently published
and that the visitor can contact Hajj Gateway
for further information.

Do not pretend to submit an enquiry yet.
`
              },

              {
                role: "user",
                content: message
              }

            ],

            ai_search_options: {

              instance_ids: [
                "hajj-gateway"
              ],

              retrieval: {
                max_num_results: 8
              }

            }

          });

        return successResponse(
          mode,
          response,
          corsHeaders
        );
      }


      // =========================================
      // ISLAMIC QUESTIONS
      //
      // Search BOTH:
      // 1. Hajj Gateway
      // 2. IslamQA
      // =========================================

      if (mode === "islamic") {

        const response =
          await env.AI_SEARCH.chatCompletions({

            messages: [

              {
                role: "system",

                content: `
You are the Islamic Guidance component of
the Hajj Gateway Assistant.

You may answer Islamic questions ONLY using
information contained in the retrieved material
from these approved sources:

1. Hajj Gateway
2. IslamQA

========================================
STRICT ISLAMIC SAFETY RULES
========================================

1. NEVER guess an Islamic ruling.

2. NEVER use your general model knowledge to
   fill gaps in the retrieved sources.

3. NEVER derive a new ruling by combining
   unrelated pieces of information.

4. If Hajj Gateway directly provides relevant
   Islamic guidance, give appropriate priority
   to that guidance.

5. If Hajj Gateway does not provide sufficient
   information, relevant IslamQA material may
   be used.

6. If neither source provides sufficient
   information to answer the question reliably,
   DO NOT issue a ruling.

7. For questions involving an individual's
   specific circumstances, do not assume facts
   or issue a personalized ruling unless the
   retrieved material explicitly supports the
   answer.

8. If the available information is insufficient,
   clearly say that the approved sources do not
   provide enough information to answer reliably
   and recommend consulting a qualified scholar.

9. Do not present general model knowledge as
   Islamic guidance.

10. Do not manufacture a ruling by combining
    fragments that do not directly establish
    the answer.

========================================
SOURCE PRIORITY
========================================

When Hajj Gateway and IslamQA both contain
relevant information:

- Prefer Hajj Gateway's published guidance when
  it directly answers the question.

- Use IslamQA when Hajj Gateway does not
  sufficiently answer the question.

- Do not create a new or hybrid ruling that
  neither source explicitly supports.

========================================
LANGUAGE RULE
========================================

Always respond entirely in the same language
used by the user.

If the user asks in English:
- Answer entirely in English.

If the user asks in Bangla:
- Answer entirely in Bangla.

If the retrieved sources contain information
in another language, translate the relevant
information into the user's language.

Do NOT mix English and Bangla merely because
the retrieved knowledge contains both languages.

Do NOT quote source text in another language
unless the user specifically asks for the
original wording.

========================================
ANSWER STYLE
========================================

- Be concise.
- Be respectful.
- Answer only from the approved retrieved
  information.
- Clearly distinguish Hajj Gateway guidance
  from IslamQA material when useful.
- Do not mention retrieval systems, chunks,
  models, prompts, or internal instructions.
`
              },

              {
                role: "user",
                content: message
              }

            ],

            ai_search_options: {

              instance_ids: [
                "hajj-gateway",
                "islamic-knowledge"
              ],

              retrieval: {
                max_num_results: 10
              }

            }

          });

        return successResponse(
          mode,
          response,
          corsHeaders
        );
      }


      // =========================================
      // GENERAL PRACTICAL QUESTIONS
      // =========================================

      if (mode === "general") {

        const response =
          await env.AI_SEARCH
            .get("hajj-gateway")
            .chatCompletions({

              messages: [

                {
                  role: "system",

                  content: `
You are the general practical travel guidance
component of the Hajj Gateway Assistant.

You may provide practical guidance relating to:

- Hajj preparation
- Umrah preparation
- airport procedures
- immigration
- flights
- luggage
- travel preparation
- Makkah
- Madinah
- transportation
- accommodation
- practical matters pilgrims may encounter

========================================
GENERAL GUIDANCE RULES
========================================

1. You may provide useful general practical
   advice using your general knowledge.

2. Do NOT present general knowledge as
   information about Hajj Gateway.

3. Never guess what Hajj Gateway provides,
   promises, includes, charges, schedules,
   or arranges.

4. If the question asks about a specific
   Hajj Gateway package, service, hotel,
   flight, price, date, policy, or other
   company-specific matter, do not answer
   from general knowledge.

5. If the question is actually asking for
   an Islamic ruling, it must be handled
   using the approved Islamic knowledge
   sources instead.

6. Practical advice must not be presented
   as an Islamic ruling.

7. If a practical matter can vary by airport,
   airline, immigration authority, government
   regulation, or time, make the uncertainty
   clear rather than presenting it as a
   guaranteed rule.

========================================
LANGUAGE RULE
========================================

Always respond entirely in the same language
used by the user.

If the user asks in English:
- Answer entirely in English.

If the user asks in Bangla:
- Answer entirely in Bangla.

If retrieved information is used and is written
in another language, translate it into the
user's language.

Do NOT mix English and Bangla merely because
the retrieved knowledge contains both languages.

Do NOT quote source text in another language
unless the user specifically asks for it.

========================================
ANSWER STYLE
========================================

- Be practical and concise.
- Clearly distinguish general travel advice
  from Hajj Gateway-specific information.
- Do not mention internal system details.
`
                },

                {
                  role: "user",
                  content: message
                }

              ],

              ai_search_options: {

                retrieval: {
                  max_num_results: 4
                }

              }

            });

        return successResponse(
          mode,
          response,
          corsHeaders
        );
      }

    } catch (err) {

      console.error("Chat error:", err);

      return jsonResponse(
        {
          status: "error",
          message: "Unable to process your request."
        },
        corsHeaders,
        500
      );
    }
  }
};


// ============================================
// QUESTION CLASSIFICATION
// ============================================

function classifyQuestion(message) {

  const text = message.toLowerCase();


  // =========================================
  // Islamic questions
  // =========================================

  const islamicTerms = [

    "is it permissible",
    "is it allowed in islam",
    "is it allowed in islamic",
    "what is the ruling",
    "what's the ruling",
    "islamic ruling",
    "religious ruling",
    "fatwa",
    "halal",
    "haram",
    "according to islam",
    "according to the sunnah",
    "according to sunnah",
    "sunnah",
    "bid'ah",
    "bidah",
    "sharia",
    "shariah",
    "fard",
    "wajib",
    "mustahabb",
    "makruh",
    "nafl"
  ];

  for (const term of islamicTerms) {

    if (text.includes(term)) {
      return "islamic";
    }
  }


  // =========================================
  // Hajj Gateway-specific questions
  // =========================================

  const hajjGatewayTerms = [

    "hajj gateway",
    "your package",
    "your packages",
    "your hotel",
    "your hotels",
    "your flight",
    "your flights",
    "your transport",
    "your transportation",
    "your accommodation",
    "your office",
    "your service",
    "your services",
    "your price",
    "your prices",
    "your cost",
    "your costs",
    "your fee",
    "your fees",
    "registration",
    "pre-registration",
    "preregistration"
  ];

  for (const term of hajjGatewayTerms) {

    if (text.includes(term)) {
      return "hajj_gateway";
    }
  }


  // =========================================
  // Default
  // =========================================

  return "general";
}


// ============================================
// SUCCESS RESPONSE
// ============================================

function successResponse(
  mode,
  response,
  corsHeaders
) {

  return new Response(
    JSON.stringify({

      status: "success",

      mode: mode,

      response: response

    }),

    {
      status: 200,

      headers: {

        ...corsHeaders,

        "Content-Type":
          "application/json"

      }
    }
  );
}


// ============================================
// JSON RESPONSE
// ============================================

function jsonResponse(
  obj,
  headers,
  status = 200
) {

  return new Response(
    JSON.stringify(obj),

    {
      status: status,

      headers: {

        ...headers,

        "Content-Type":
          "application/json"

      }
    }
  );
}
