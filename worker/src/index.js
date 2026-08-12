export default {
  async fetch(request, env) {

    // CORS headers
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

    // Handle browser preflight
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    // Only allow POST
    if (request.method !== "POST") {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: corsHeaders
      });
    }

    try {

      // Read JSON from your website
      const data = await request.json();

      // Send enquiry to Cloudflare Queue
      await env.ENQUIRY_QUEUE.send(data);

      // Queue has successfully accepted the message.
      // Return immediately to the website.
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

      console.error("Failed to enqueue enquiry:", err);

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


  // Cloudflare Queue Consumer
  async queue(batch, env, ctx) {

    // Your existing Google Apps Script URL
    const scriptUrl =
      "https://script.google.com/macros/s/AKfycbzXYHQPMm_MURizfGY7Xcfbe5EWFvBDsuJ8EK0IsmC96pjg0LHst-OdIixhi2C1dgZRXQ/exec";

    for (const message of batch.messages) {

      const data = message.body;

      console.log("Processing enquiry:", {
        messageId: message.id,
        attempt: message.attempts
      });

      try {

        // Build the exact parameters expected by Apps Script
        const params = new URLSearchParams();

        params.append("name", data.name || "");
        params.append("phone", data.phone || "");
        params.append("email", data.email || "");
        params.append("hajjYear", data.hajjYear || "");
        params.append("packageInterest", data.packageInterest || "");
        params.append("numPilgrims", data.numPilgrims || "");
        params.append("heardAbout", data.heardAbout || "");
        params.append("referrerName", data.referrerName || "");
        params.append("message", data.message || "");

        // Secret stored in Cloudflare
        params.append("token", env.APPS_SCRIPT_SECRET);

        // Forward request to Google Apps Script
        const response = await fetch(scriptUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded"
          },
          body: params.toString()
        });

        if (!response.ok) {
          const text = await response.text();

          console.error("Google Apps Script returned HTTP error:", {
            status: response.status,
            response: text
          });

          // IMPORTANT:
          // Throwing causes Cloudflare Queue to retry the message.
          throw new Error(
            `Google Apps Script returned HTTP ${response.status}`
          );
        }

        console.log("Enquiry successfully submitted to Google Apps Script:", {
          messageId: message.id
        });

        // No explicit ack required here.
        // Successful completion of queue() processing acknowledges
        // the message automatically.

      } catch (err) {

        console.error("Failed to process enquiry:", {
          messageId: message.id,
          attempt: message.attempts,
          error: err.message
        });

        // IMPORTANT:
        // Re-throw so Cloudflare knows processing failed
        // and retries the message.
        throw err;
      }
    }
  }
};
