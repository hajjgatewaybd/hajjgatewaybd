export default {
  async fetch(request, env) {

    // ===============================
    // CORS headers
    // ===============================

    const origin = request.headers.get("Origin");

    const allowedOrigins = [
      "https://hajjgatewaybd.com",
      "https://www.hajjgatewaybd.com"
    ];

    const corsHeaders = {
      "Access-Control-Allow-Origin": allowedOrigins.includes(origin)
        ? origin
        : "https://hajjgatewaybd.com",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    };


    // ===============================
    // Handle browser preflight
    // ===============================

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }


    // ===============================
    // Only allow POST
    // ===============================

    if (request.method !== "POST") {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: corsHeaders
      });
    }


    try {

      // ===============================
      // Read JSON from website
      // ===============================

      const data = await request.json();


      // ===============================
      // Generate unique enquiry ID
      // ===============================

      const enquiryId =
        "HG-" +
        new Date().toISOString()
          .replace(/[-:TZ.]/g, "")
          .slice(0, 14) +
        "-" +
        crypto.randomUUID()
          .replace(/-/g, "")
          .slice(0, 8)
          .toUpperCase();


      // ===============================
      // Add metadata
      // ===============================

      const enquiry = {
        ...data,
        enquiryId: enquiryId,
        source: "Website Form"
      };


      // ===============================
      // Send enquiry to Cloudflare Queue
      // ===============================

      await env.ENQUIRY_QUEUE.send(enquiry);


      // ===============================
      // Return immediately to website
      // ===============================

      return new Response(
        JSON.stringify({
          success: true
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

      console.error(
        "Failed to enqueue enquiry:",
        err
      );

      return new Response(
        JSON.stringify({
          success: false,
          error: "Unable to submit enquiry"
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


  // ===============================
  // Cloudflare Queue Consumer
  // ===============================

  async queue(batch, env, ctx) {

    const scriptUrl =
      "https://script.google.com/macros/s/AKfycbzXYHQPMm_MURizfGY7Xcfbe5EWFvBDsuJ8EK0IsmC96pjg0LHst-OdIixhi2C1dgZRXQ/exec";


    for (const message of batch.messages) {

      const data = message.body;

      console.log(
        "Processing enquiry:",
        {
          messageId: message.id,
          attempt: message.attempts,
          enquiryId: data.enquiryId
        }
      );


      try {

        // ===============================
        // Build Apps Script parameters
        // ===============================

        const params = new URLSearchParams();

        params.append(
          "name",
          data.name || ""
        );

        params.append(
          "phone",
          data.phone || ""
        );

        params.append(
          "email",
          data.email || ""
        );

        params.append(
          "hajjYear",
          data.hajjYear || ""
        );

        params.append(
          "packageInterest",
          data.packageInterest || ""
        );

        params.append(
          "numPilgrims",
          data.numPilgrims || ""
        );

        params.append(
          "heardAbout",
          data.heardAbout || ""
        );

        params.append(
          "referrerName",
          data.referrerName || ""
        );

        params.append(
          "message",
          data.message || ""
        );

        // New metadata
        params.append(
          "enquiryId",
          data.enquiryId || ""
        );

        params.append(
          "source",
          data.source || "Website Form"
        );

        // Secret stored in Cloudflare
        params.append(
          "token",
          env.APPS_SCRIPT_SECRET
        );


        // ===============================
        // Forward to Google Apps Script
        // ===============================

        const response = await fetch(
          scriptUrl,
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/x-www-form-urlencoded"
            },

            body: params.toString()
          }
        );


        // ===============================
        // Handle Apps Script failure
        // ===============================

        if (!response.ok) {

          const text =
            await response.text();

          console.error(
            "Google Apps Script HTTP error:",
            {
              status: response.status,
              response: text,
              enquiryId: data.enquiryId
            }
          );

          // Throwing causes Cloudflare Queue
          // to retry the message.
          throw new Error(
            `Google Apps Script returned HTTP ${response.status}`
          );
        }


        // ===============================
        // Check Apps Script response
        // ===============================

        const result =
          await response.json();


        if (result.status !== "success") {

          console.error(
            "Google Apps Script reported failure:",
            {
              result: result,
              enquiryId: data.enquiryId
            }
          );

          // Important:
          // Make Queue retry if Apps Script
          // explicitly reports an error.
          throw new Error(
            result.message ||
            "Google Apps Script processing failed"
          );
        }


        // ===============================
        // Success
        // ===============================

        console.log(
          "Enquiry successfully processed:",
          {
            enquiryId: data.enquiryId,
            duplicate: result.duplicate || false
          }
        );

        // Successful completion acknowledges
        // the queue message automatically.

      } catch (err) {

        console.error(
          "Failed to process enquiry:",
          {
            enquiryId: data.enquiryId,
            attempt: message.attempts,
            error: err.message
          }
        );

        // IMPORTANT:
        // Re-throw so Cloudflare retries.
        throw err;
      }
    }
  }
};
