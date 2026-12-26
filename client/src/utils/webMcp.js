let toolsRegistered = false;

/**
 * Registers WebMCP tools when the browser exposes navigator.modelContext or document.modelContext.
 * Safe no-op in browsers without WebMCP support.
 */
export function registerWebMcpTools(navigate) {
  if (toolsRegistered || typeof window === "undefined") return;

  const modelContext =
    (typeof navigator !== "undefined" && navigator.modelContext) ||
    (typeof document !== "undefined" && document.modelContext) ||
    null;

  if (!modelContext || typeof modelContext.registerTool !== "function") {
    return;
  }

  toolsRegistered = true;

  const apiBase = (
    import.meta.env.VITE_API_URL || "https://vipstream247-production.up.railway.app/api"
  ).replace(/\/+$/, "");

  const tools = [
    {
      name: "search_matches",
      description:
        "Search live and upcoming sports matches, teams, and leagues on ViaPlayCast.",
      inputSchema: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Team, league, or match name to search for (e.g. Arsenal, NBA, UFC).",
          },
        },
        required: ["query"],
      },
      execute: async ({ query }) => {
        const q = String(query || "").trim();
        if (!q) return { content: [{ type: "text", text: "Please provide a search query." }] };
        const res = await fetch(`${apiBase}/search?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        return { content: [{ type: "text", text: JSON.stringify(data) }] };
      },
    },
    {
      name: "browse_sport_category",
      description: "Navigate to a sports category schedule page on ViaPlayCast.",
      inputSchema: {
        type: "object",
        properties: {
          sport: {
            type: "string",
            description:
              "Sport slug such as all, soccer, fighting, american-football, basketball, rugby, hockey, motorsport, golf, tennis, or baseball.",
          },
        },
        required: ["sport"],
      },
      execute: async ({ sport }) => {
        const slug = String(sport || "all").trim().toLowerCase();
        const target = slug === "all" ? "/" : `/cate/${encodeURIComponent(slug)}`;
        if (typeof navigate === "function") navigate(target);
        else window.location.assign(target);
        return { content: [{ type: "text", text: `Navigated to ${target}` }] };
      },
    },
    {
      name: "view_pricing_plans",
      description: "Open the subscription plans and pricing page.",
      inputSchema: {
        type: "object",
        properties: {},
      },
      execute: async () => {
        if (typeof navigate === "function") navigate("/price");
        else window.location.assign("/price");
        return { content: [{ type: "text", text: "Navigated to /price" }] };
      },
    },
    {
      name: "open_contact_page",
      description: "Open the ViaPlayCast customer support contact form.",
      inputSchema: {
        type: "object",
        properties: {},
      },
      execute: async () => {
        if (typeof navigate === "function") navigate("/contact");
        else window.location.assign("/contact");
        return { content: [{ type: "text", text: "Navigated to /contact" }] };
      },
    },
  ];

  for (const tool of tools) {
    try {
      modelContext.registerTool(tool);
    } catch {
      // Ignore duplicate registration or unsupported browser variations
    }
  }
}
