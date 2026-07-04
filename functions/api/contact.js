export async function onRequestPost(context) {

    const data = await context.request.json();

    const response = await fetch(
        "https://script.google.com/macros/s/AKfycbzXYHQPMm_MURizfGY7Xcfbe5EWFvBDsuJ8EK0IsmC96pjg0LHst-OdIixhi2C1dgZRXQ/exec",
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-API-Key": context.env.APPS_SCRIPT_SECRET
            },
            body: JSON.stringify(data)
        }
    );

    return new Response(await response.text(), {
        status: response.status
    });
}
