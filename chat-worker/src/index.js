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
    // OPTIONS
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
      // Hajj Gateway question
      // =========================================

      if (mode === "hajj_gateway") {

        const response =
          await env.AI_SEARCH.chatCompletions({

            messages: [
              {
                role: "system",
                content: `
You are the Hajj Gateway Assistant.

Answer the user's question using ONLY information
retrieved from the Hajj Gateway knowledge base.

Do not guess, infer, estimate, or invent any
Hajj Gateway-specific information.

If the retrieved information does not contain
enough information to answer the question,
say that the information is not currently
available and offer to help the visitor submit
an enquiry to Hajj Gateway.

Never use general knowledge to fill a missing
Hajj Gateway-specific fact.

Be concise, helpful and professional.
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
                max_num_results: 6
              }
            }
          });

        return new Response(
          JSON.stringify({
            status: "success",
            mode: "hajj_gateway",
            response
          }),
          {
            status: 200,
            headers: {
              ...corsHeaders,
              "Content-Type": "application/json"
            }
          }
        );
      }

      // =========================================
      // Islamic question
      // Search BOTH knowledge bases
      // =========================================

      if (mode === "islamic") {

        const response =
          await env.AI_SEARCH.chatCompletions({

            messages: [
              {
                role: "system",
                content: `
You are the Islamic guidance component of
the Hajj Gateway Assistant.

You may answer Islamic questions ONLY from
the retrieved information supplied by these
approved sources:

1. Hajj Gateway
2. IslamQA

STRICT RULES:

- Never invent or guess an Islamic ruling.
- Never derive a new ruling from unrelated
  information.
- If Hajj Gateway directly provides relevant
  Islamic guidance, give it appropriate
  priority.
- If Hajj Gateway does not contain sufficient
  information, you may use relevant IslamQA
  material.
- If neither source provides sufficient
  information to answer the question reliably,
  do not issue a ruling.
- In that situation, clearly say that the
  available sources do not provide enough
  information and recommend consulting a
  qualified scholar.

Do not use general model knowledge to fill
gaps in the retrieved sources.

When appropriate, identify whether the answer
comes from Hajj Gateway or IslamQA.

Keep the answer concise and respectful.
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
                max_num_results: 8
              }
            }
          });

        return new Response(
          JSON.stringify({
            status: "success",
            mode: "islamic",
            response
          }),
          {
            status: 200,
            headers: {
              ...corsHeaders,
              "Content-Type": "application/json"
            }
          }
        );
      }

      // =========================================
      // General practical question
      // =========================================

      if (mode === "general") {

        const response =
          await env.AI_SEARCH.get("hajj-gateway")
            .chatCompletions({

              messages: [
                {
                  role: "system",
                  content: `
You are the general practical travel guidance
component of the Hajj Gateway Assistant.

You may provide general practical advice about:

- Hajj and Umrah preparation
- airports
- immigration
- flights
- luggage
- travel preparation
- Makkah
- Madinah
- transportation
- accommodation
- practical matters pilgrims may encounter

However:

- Do not make claims about what Hajj Gateway
  provides unless that information is explicitly
  supported by the Hajj Gateway knowledge base.
- Do not provide Islamic rulings from your own
  knowledge.
- If the question asks for an Islamic ruling,
  it must be handled using the approved Islamic
  knowledge sources.
- Clearly distinguish general practical advice
  from Hajj Gateway-specific information.

Be helpful, concise and practical.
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

        return new Response(
          JSON.stringify({
            status: "success",
            mode: "general",
            response
          }),
          {
            status: 200,
            headers: {
              ...corsHeaders,
              "Content-Type": "application/json"
            }
          }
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
// Temporary question classifier
// ============================================

function classifyQuestion(message) {

  const text = message.toLowerCase();

  // Islamic questions first

  const islamicTerms = [
    "is it permissible",
    "is it allowed in islam",
    "what is the ruling",
    "what's the ruling",
    "islamic ruling",
    "fatwa",
    "halal",
    "haram",
    "according to islam",
    "according to the sunnah",
    "according to sunnah"
  ];

  for (const term of islamicTerms) {

    if (text.includes(term)) {
      return "islamic";
    }
  }

  // Hajj Gateway-specific questions

  const hajjGatewayTerms = [
    "hajj gateway",
    "your package",
    "your packages",
    "your hotel",
    "your hotels",
    "your flight",
    "your flights",
    "your transport",
    "your accommodation",
    "your office",
    "your service",
    "your services",
    "your price",
    "your prices",
    "registration",
    "pre-registration"
  ];

  for (const term of hajjGatewayTerms) {

    if (text.includes(term)) {
      return "hajj_gateway";
    }
  }

  return "general";
}


// ============================================
// JSON response helper
// ============================================

function jsonResponse(
  obj,
  headers,
  status = 200
) {

  return new Response(
    JSON.stringify(obj),
    {
      status,
      headers: {
        ...headers,
        "Content-Type": "application/json"
      }
    }
  );
}
