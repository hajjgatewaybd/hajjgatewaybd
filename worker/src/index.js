/**
 * Welcome to Cloudflare Workers! This is your first worker.
 *
 * - Run "npm run dev" in your terminal to start a development server
 * - Open a browser tab at http://localhost:8787/ to see your worker in action
 * - Run "npm run deploy" to publish your worker
 *
 * Learn more at https://developers.cloudflare.com/workers/
 */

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

      // Your Google Apps Script URL
      const scriptUrl =
        "https://script.google.com/macros/s/AKfycbzXYHQPMm_MURizfGY7Xcfbe5EWFvBDsuJ8EK0IsmC96pjg0LHst-OdIixhi2C1dgZRXQ/exec";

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

        return new Response(
          JSON.stringify({
            success: false,
            error: text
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

      return new Response(
        JSON.stringify({
          success: false,
          error: err.message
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
  async queue(batch, env, ctx) {
  for (const message of batch.messages) {
    console.log("Received queue message:", message.body);
  }
}
};
