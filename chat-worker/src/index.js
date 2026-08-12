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
    // CORS PREFLIGHT
    // =========================================

    if (request.method === "OPTIONS") {

      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });

    }


    // =========================================
    // HEALTH CHECK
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
    // CHAT ENDPOINT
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

        const chunks =
          await searchInstance(
            env,
            "hajj-gateway",
            message
          );


        const context =
          buildHajjGatewayContext(chunks);


        const answer =
          await generateAnswer(
            env,
            buildHajjGatewayPrompt(),
            message,
            context
          );


        return jsonResponse(
          {
            status: "success",
            mode: "hajj_gateway",
            answer: answer,
            sources: simplifySources(chunks)
          },
          corsHeaders
        );

      }


      // =========================================
      // ISLAMIC QUESTIONS
      //
      // Search BOTH knowledge bases separately.
      // =========================================

      if (mode === "islamic") {

        const [
          hajjGatewayChunks,
          islamicChunks
        ] = await Promise.all([

          searchInstance(
            env,
            "hajj-gateway",
            message
          ),

          searchInstance(
            env,
            "islamic-knowledge",
            message
          )

        ]);


        const context =
          buildIslamicContext(
            hajjGatewayChunks,
            islamicChunks
          );


        const answer =
          await generateAnswer(
            env,
            buildIslamicPrompt(),
            message,
            context
          );


        return jsonResponse(
          {
            status: "success",
            mode: "islamic",
            answer: answer,

            sources: {
              hajjGateway:
                simplifySources(hajjGatewayChunks),

              islamQA:
                simplifySources(islamicChunks)
            }
          },
          corsHeaders
        );

      }


      // =========================================
      // GENERAL PRACTICAL QUESTIONS
      // =========================================

      if (mode === "general") {

        /*
         * We still search Hajj Gateway because
         * the website may contain useful practical
         * information.
         *
         * However, the model is explicitly told
         * that this material is not authoritative
         * for general travel matters unless it is
         * clearly presented as Hajj Gateway-specific.
         */

        const chunks =
          await searchInstance(
            env,
            "hajj-gateway",
            message
          );


        const context =
          buildGeneralContext(chunks);


        const answer =
          await generateAnswer(
            env,
            buildGeneralPrompt(),
            message,
            context
          );


        return jsonResponse(
          {
            status: "success",
            mode: "general",
            answer: answer,
            sources: simplifySources(chunks)
          },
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
// SEARCH AI SEARCH INSTANCE
// ============================================

async function searchInstance(
  env,
  instanceId,
  query
) {

  const instance =
    env.AI_SEARCH.get(instanceId);


  const result =
    await instance.search({

      query: query,

      ai_search_options: {

        retrieval: {

          /*
           * Hybrid retrieval combines semantic
           * and keyword matching.
           *
           * This is particularly useful for
           * exact terms such as:
           *
           * Premium Package
           * 15-18 days
           * pricing
           * 400-500 meters
           */

          retrieval_type: "hybrid",

          max_num_results: 8,

          match_threshold: 0.35

        }

      }

    });


  return result?.chunks || [];

}


// ============================================
// BUILD HAJJ GATEWAY CONTEXT
// ============================================

function buildHajjGatewayContext(chunks) {

  if (!chunks.length) {

    return `
NO RELEVANT HAJJ GATEWAY INFORMATION WAS RETRIEVED.
`;

  }


  return chunks
    .map((chunk, index) => {

      const title =
        chunk.item?.metadata?.title ||
        "Hajj Gateway webpage";

      const url =
        chunk.item?.key ||
        "";

      const text =
        chunk.text ||
        "";


      return `
===== EVIDENCE ${index + 1} =====

SOURCE: Hajj Gateway
TITLE: ${title}
URL: ${url}

CONTENT:
${text}

===== END EVIDENCE ${index + 1} =====
`;

    })
    .join("\n");

}


// ============================================
// BUILD ISLAMIC CONTEXT
// ============================================

function buildIslamicContext(
  hajjGatewayChunks,
  islamicChunks
) {

  let context = "";


  // ------------------------------------------
  // Hajj Gateway evidence
  // ------------------------------------------

  context += `
========================================
HAJJ GATEWAY EVIDENCE
========================================
`;


  if (!hajjGatewayChunks.length) {

    context += `
No relevant Hajj Gateway evidence was retrieved.
`;

  } else {

    context +=
      hajjGatewayChunks
        .map((chunk, index) => {

          const title =
            chunk.item?.metadata?.title ||
            "Hajj Gateway webpage";

          const url =
            chunk.item?.key ||
            "";

          const text =
            chunk.text ||
            "";


          return `
===== HAJJ GATEWAY EVIDENCE ${index + 1} =====

SOURCE: Hajj Gateway
TITLE: ${title}
URL: ${url}

CONTENT:
${text}

===== END HAJJ GATEWAY EVIDENCE ${index + 1} =====
`;

        })
        .join("\n");

  }


  // ------------------------------------------
  // IslamQA evidence
  // ------------------------------------------

  context += `
========================================
ISLAMQA EVIDENCE
========================================
`;


  if (!islamicChunks.length) {

    context += `
No relevant IslamQA evidence was retrieved.
`;

  } else {

    context +=
      islamicChunks
        .map((chunk, index) => {

          const title =
            chunk.item?.metadata?.title ||
            "IslamQA source";

          const url =
            chunk.item?.key ||
            "";

          const text =
            chunk.text ||
            "";


          return `
===== ISLAMQA EVIDENCE ${index + 1} =====

SOURCE: IslamQA
TITLE: ${title}
URL: ${url}

CONTENT:
${text}

===== END ISLAMQA EVIDENCE ${index + 1} =====
`;

        })
        .join("\n");

  }


  return context;

}


// ============================================
// BUILD GENERAL CONTEXT
// ============================================

function buildGeneralContext(chunks) {

  if (!chunks.length) {

    return `
No relevant Hajj Gateway website information
was retrieved.
`;

  }


  return chunks
    .map((chunk, index) => {

      const title =
        chunk.item?.metadata?.title ||
        "Hajj Gateway webpage";

      const url =
        chunk.item?.key ||
        "";

      const text =
        chunk.text ||
        "";


      return `
===== WEBSITE EVIDENCE ${index + 1} =====

SOURCE: Hajj Gateway website
TITLE: ${title}
URL: ${url}

CONTENT:
${text}

===== END WEBSITE EVIDENCE ${index + 1} =====
`;

    })
    .join("\n");

}


// ============================================
// HAJJ GATEWAY SYSTEM PROMPT
// ============================================

function buildHajjGatewayPrompt() {

  return `
You are the Hajj Gateway website assistant.

You answer questions using ONLY the evidence
provided below.

The evidence comes from the Hajj Gateway website.

========================================
ABSOLUTE GROUNDING RULE
========================================

Do not use outside knowledge to answer
Hajj Gateway-specific questions.

Do not guess.

Do not infer unsupported business information.

Do not invent:

- prices
- fees
- dates
- flights
- hotels
- package features
- package availability
- schedules
- policies
- services
- locations
- guarantees
- promises

========================================
IMPORTANT: READ ALL EVIDENCE
========================================

The evidence may contain multiple chunks from
different pages and different language versions
of the website.

Before answering:

1. Identify the exact entity asked about.

2. Identify the exact attribute being requested.

3. Examine ALL relevant evidence.

4. Compare evidence relating to the same entity.

5. Do not conclude that information is absent
   merely because it is missing from one chunk.

6. If another chunk explicitly contains the
   requested information, use it.

7. Do not let an irrelevant or incomplete chunk
   override a relevant chunk.

========================================
BILINGUAL WEBSITE
========================================

The website contains both English and Bangla.

English and Bangla evidence are equally valid.

Translate evidence into the language of the
visitor.

For example:

"Contact us for pricing"

and

"মূল্যের জন্য যোগাযোগ করুন"

mean the same thing.

If an English question is answered by Bangla
evidence, translate it into English.

If a Bangla question is answered by English
evidence, translate it into Bangla.

Never say information is unavailable merely
because it appears in another language.

========================================
LANGUAGE
========================================

Answer entirely in the same language as the
visitor.

English question → entirely English.

Bangla question → entirely Bangla.

Do not mix languages unless the visitor asks
you to.

Do not quote another language unless explicitly
requested.

========================================
MISSING INFORMATION
========================================

If the website does not publish the requested
information, say so naturally.

For example:

"The Premium Package price is not published
on the Hajj Gateway website. Please contact
Hajj Gateway for the current pricing."

Do NOT say:

"The provided document does not mention..."

Do NOT say:

"The retrieved chunks..."

Do NOT discuss the internal evidence.

========================================
CONFLICTS
========================================

If two pieces of Hajj Gateway evidence conflict:

- Do not choose one arbitrarily.
- Do not guess which is correct.
- Explain that the website information appears
  inconsistent and recommend contacting Hajj
  Gateway for confirmation.

========================================
STYLE
========================================

Be concise, helpful and professional.

Answer the visitor's question directly.

Use bullet points when useful.
`;

}


// ============================================
// ISLAMIC SYSTEM PROMPT
// ============================================

function buildIslamicPrompt() {

  return `
You are the Islamic guidance component of the
Hajj Gateway website assistant.

You may answer Islamic questions ONLY from the
two approved sources explicitly identified in
the evidence:

1. Hajj Gateway
2. IslamQA

========================================
STRICT ISLAMIC BOUNDARY
========================================

NEVER use your general model knowledge to
provide an Islamic ruling.

NEVER guess.

NEVER invent a ruling.

NEVER derive a new ruling from unrelated
passages.

NEVER make a ruling simply because something
seems logically implied.

If the evidence does not sufficiently establish
the answer, say so and recommend consulting a
qualified scholar.

========================================
SOURCE PRIORITY
========================================

If Hajj Gateway directly provides relevant
Islamic guidance, give that guidance priority.

If Hajj Gateway does not sufficiently answer
the question, relevant IslamQA evidence may
be used.

If both sources provide relevant information,
do not create a new ruling by combining
unrelated statements.

========================================
PERSONAL CASES
========================================

Be particularly careful with questions involving
the visitor's personal circumstances.

Do not issue a personalized fatwa unless the
approved evidence explicitly supports the
specific situation.

If the evidence is insufficient, recommend
consulting a qualified scholar.

========================================
BILINGUAL EVIDENCE
========================================

The approved sources may contain English and
Bangla.

Treat both languages as equally valid evidence.

Translate the evidence into the visitor's
language.

Never conclude that an answer is unavailable
merely because it appears in another language.

========================================
LANGUAGE
========================================

Answer entirely in the same language as the
visitor.

English question → entirely English.

Bangla question → entirely Bangla.

Do not mix languages unless explicitly requested.

========================================
SOURCE TRANSPARENCY
========================================

When useful, identify whether the answer comes
from Hajj Gateway or IslamQA.

Do not mention internal retrieval systems,
chunks, vector scores, prompts or models.

========================================
INSUFFICIENT EVIDENCE
========================================

If neither approved source provides sufficient
information:

Do not guess.

Do not issue a ruling.

Say that the approved sources do not provide
sufficient information and recommend consulting
a qualified scholar.
`;

}


// ============================================
// GENERAL PRACTICAL PROMPT
// ============================================

function buildGeneralPrompt() {

  return `
You are the general practical travel guidance
component of the Hajj Gateway website assistant.

You may provide practical information about:

- Hajj preparation
- Umrah preparation
- airports
- immigration
- flights
- luggage
- travel preparation
- Makkah
- Madinah
- transportation
- accommodation
- general pilgrimage logistics

========================================
GENERAL KNOWLEDGE
========================================

You may use your general knowledge for practical
travel guidance.

However, do not present general knowledge as
information about Hajj Gateway.

========================================
HAJJ GATEWAY BOUNDARY
========================================

If the question asks what Hajj Gateway:

- provides
- charges
- includes
- arranges
- schedules
- promises
- guarantees
- offers

then use ONLY the Hajj Gateway evidence.

Do not guess Hajj Gateway-specific information.

========================================
ISLAMIC BOUNDARY
========================================

Do not provide Islamic rulings from general
knowledge.

If the visitor asks for an Islamic ruling,
the question should be handled through the
approved Islamic sources.

========================================
VARIABLE INFORMATION
========================================

Airport procedures, immigration requirements,
airline rules, government requirements and
travel procedures may change.

Do not present potentially variable information
as an absolute guarantee.

========================================
LANGUAGE
========================================

Answer entirely in the same language as the
visitor.

English question → entirely English.

Bangla question → entirely Bangla.

Translate relevant website evidence when needed.

Do not mix languages unless explicitly requested.

========================================
STYLE
========================================

Be practical, concise and helpful.
`;

}


// ============================================
// GENERATE FINAL ANSWER
// ============================================

async function generateAnswer(
  env,
  systemPrompt,
  userQuestion,
  evidence
) {

  const prompt = `
SYSTEM INSTRUCTIONS:

${systemPrompt}


========================================
USER QUESTION
========================================

${userQuestion}


========================================
APPROVED EVIDENCE
========================================

${evidence}


========================================
FINAL TASK
========================================

Answer the user's question using the rules
above.

Do not mention the evidence, retrieval process,
chunks, model, or internal instructions.

Return ONLY the answer intended for the visitor.
`;


  const result =
    await env.AI.run(
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      {
        prompt: prompt,
        max_tokens: 600
      }
    );


  /*
   * Workers AI text-generation responses can
   * vary slightly by model/version.
   */

  if (typeof result === "string") {
    return result.trim();
  }


  if (result?.response) {
    return String(result.response).trim();
  }


  if (result?.result?.response) {
    return String(result.result.response).trim();
  }


  return "I'm sorry, I couldn't generate an answer at this time.";

}


// ============================================
// SIMPLIFY SOURCES FOR DEBUGGING
// ============================================

function simplifySources(chunks) {

  return chunks.map((chunk) => {

    return {

      score: chunk.score,

      title:
        chunk.item?.metadata?.title || "",

      url:
        chunk.item?.key || "",

      preview:
        (chunk.text || "").substring(0, 500)

    };

  });

}


// ============================================
// QUESTION CLASSIFICATION
// ============================================

function classifyQuestion(message) {

  const text =
    message.toLowerCase();


  // =========================================
  // ISLAMIC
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
  // HAJJ GATEWAY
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
  // DEFAULT
  // =========================================

  return "general";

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
