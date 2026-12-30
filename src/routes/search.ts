import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { closestFirst } from "../addresses/house";
import { getAllProviders, getProvider } from "../providers/registry";
import { searchProvider } from "../providers/search";
import {
  apiErrorResponse,
  internalErrorResponse,
  rateLimitResponse,
  searchResponseSchema,
  validationErrorResponse,
} from "./schemas";

const app = new OpenAPIHono();

const route = createRoute({
  description: "Search for addresses across all providers, or a specific one",
  method: "get",
  operationId: "searchAddresses",
  path: "/api/v1/search",
  request: {
    query: z.object({
      provider: z.string().min(1).optional().openapi({
        description: "Optional provider ID. Omit to search every provider.",
        example: "trv",
      }),
      q: z.string().min(2).openapi({
        description: "Address query. At least two characters are required.",
        example: "Kongens gate 1",
      }),
    }),
  },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: searchResponseSchema,
        },
      },
      description: "Search results",
    },
    400: validationErrorResponse,
    404: apiErrorResponse("Provider not found", {
      error: {
        code: "PROVIDER_NOT_FOUND",
        message: "Unknown provider: example",
      },
    }),
    429: rateLimitResponse,
    500: internalErrorResponse,
  },
  summary: "Search for addresses",
  tags: ["Search"],
});

app.openapi(route, async (c) => {
  const { q, provider: providerId } = c.req.valid("query");

  if (providerId) {
    const provider = getProvider(providerId);
    if (!provider) {
      return c.json(
        {
          error: {
            code: "PROVIDER_NOT_FOUND",
            message: `Unknown provider: ${providerId}`,
          },
        },
        // biome-ignore lint/suspicious/noExplicitAny: OpenAPI route typing limitation
        404 as any
      );
    }
    const matches = closestFirst(q, await searchProvider(provider, q));
    return c.json(
      {
        results: matches.map((m) => ({ ...m, provider: providerId })),
      },
      200
    );
  }

  // Search all providers in parallel
  const providers = getAllProviders();
  const results = await Promise.allSettled(
    providers.map(async (p) => {
      const matches = closestFirst(q, await searchProvider(p, q));
      return matches.map((m) => ({ ...m, provider: p.id }));
    })
  );

  const allResults = results
    // biome-ignore lint/suspicious/noExplicitAny: PromiseSettledResult requires any
    .filter((r): r is PromiseFulfilledResult<any[]> => r.status === "fulfilled")
    .flatMap((r) => r.value);

  return c.json({ results: allResults }, 200);
});

export { app as searchRoute };
