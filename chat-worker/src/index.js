export default {
  async fetch(request, env) {
    try {
      const instance = env.AI_SEARCH.get("hajj-gateway");

      const results = await instance.search({
        query: "What Hajj packages does Hajj Gateway offer?"
      });

      return new Response(
        JSON.stringify(results, null, 2),
        {
          headers: {
            "Content-Type": "application/json"
          }
        }
      );

    } catch (err) {
      return new Response(
        JSON.stringify({
          error: err.message,
          stack: err.stack
        }, null, 2),
        {
          status: 500,
          headers: {
            "Content-Type": "application/json"
          }
        }
      );
    }
  }
};
