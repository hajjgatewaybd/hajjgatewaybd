export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // -----------------------------------------
    // CORS
    // -----------------------------------------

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

      "Access-Control-Allow-Methods": "POST, OPTIONS",

      "Access-Control-Allow-Headers":
        "Content-Type"
    };

    // -----------------------------------------
    // Preflight
    // -----------------------------------------

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    // -----------------------------------------
    // Health check
    // -----------------------------------------

    if (request.method === "GET" && url.pathname === "/") {
      return jsonResponse(
        {
          status: "ok",
          service: "Hajj Gateway Chat"
        },
        corsHeaders
      );
    }

    // -----------------------------------------
    // Chat endpoint
    // -----------------------------------------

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
      // Hajj Gateway-specific question
      // =========================================

      if (mode === "hajj_gateway") {
        const hajjGateway =
          env.AI_SEARCH.get("hajj-gateway");

        const results =
          await hajjGateway.search({
            query: message
          });

        return jsonResponse(
          {
            status: "success",
            mode: "hajj_gateway",
            sources: {
              hajjGateway: results
            }
          },
          corsHeaders
        );
      }

      // =========================================
      // Islamic question
      //
      // Search BOTH knowledge bases
      // =========================================

      if (mode === "islamic") {
        const hajjGateway =
          env.AI_SEARCH.get("hajj-gateway");

        const islamicKnowledge =
          env.AI_SEARCH.get("islamic-knowledge");

        // Run both searches concurrently
        const [
          hajjGatewayResults,
          islamicResults
        ] = await Promise.all([
          hajjGateway.search({
            query: message
          }),

          islamicKnowledge.search({
            query: message
          })
        ]);

        return jsonResponse(
          {
            status: "success",
            mode: "islamic",

            sources: {
              hajjGateway: hajjGatewayResults,
              islamQA: islamicResults
            }
          },
          corsHeaders
        );
      }

      // =========================================
      // General practical question
      // =========================================

      return jsonResponse(
        {
          status: "success",
          mode: "general",
          message:
            "General practical guidance will be handled here."
        },
        corsHeaders
      );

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
// Question Classification
// ============================================

function classifyQuestion(message) {
  const text = message.toLowerCase();

  // -----------------------------------------
  // Islamic questions
  // Check this BEFORE Hajj Gateway terms.
  // -----------------------------------------

  const islamicTerms = [
    "is it permissible",
    "is it allowed in islam",
    "is it allowed in islamic",
    "what is the ruling",
    "what's the ruling",
    "islamic ruling",
    "fatwa",
    "halal",
    "haram",
    "according to islam",
    "according to the sunnah",
    "according to sunnah",
    "sunnah",
    "can i",
    "may i"
  ];

  for (const term of islamicTerms) {
    if (text.includes(term)) {
      return "islamic";
    }
  }

  // -----------------------------------------
  // Hajj Gateway-specific questions
  // -----------------------------------------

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

  // -----------------------------------------
  // Default
  // -----------------------------------------

  return "general";
}


// ============================================
// JSON Response
// ============================================

function jsonResponse(obj, headers, status = 200) {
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
