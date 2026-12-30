import { Hono } from "hono";
import { sameHouse } from "../addresses/house";
import { getProvider } from "../providers/registry";
import { searchProvider } from "../providers/search";

const app = new Hono();

/**
 * The provider's own addresses for one street address on the web page. Gives
 * several when the house has several entrances, and none rather than a
 * neighbour.
 */
app.get("/api/internal/houses", async (c) => {
  const { provider: providerId = "", q = "", ...where } = c.req.query();
  const provider = getProvider(providerId);
  if (!provider || q.length < 2) {
    return c.json({ results: [] }, 400);
  }
  const places = [where.postalCode ?? "", where.city ?? ""];
  try {
    const matches = await searchProvider(
      provider,
      [q, where.city].filter(Boolean).join(" ")
    );
    return c.json({ results: sameHouse(q, matches, places) });
  } catch (err) {
    console.error(`[houses] ${providerId} search failed`, err);
    const error = err instanceof Error ? err.message : String(err);
    return c.json({ error, results: [] }, 502);
  }
});

export { app as housesRoute };
