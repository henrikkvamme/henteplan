import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { originOf } from "../providers/cache";
import { getProvider } from "../providers/registry";
import type { WastePickup } from "../providers/types";
import {
  apiErrorResponse,
  internalErrorResponse,
  rateLimitResponse,
  scheduleSchema,
  validationErrorResponse,
} from "./schemas";

const app = new OpenAPIHono();

const route = createRoute({
  method: "get",
  operationId: "getSchedule",
  path: "/api/v1/schedule",
  request: {
    query: z.object({
      locationId: z.string().min(1).openapi({
        description: "Opaque location ID returned by address search.",
        example: "12345",
      }),
      provider: z.string().min(1).openapi({
        description:
          "Provider ID from search results or the providers endpoint.",
        example: "trv",
      }),
    }),
  },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: scheduleSchema,
        },
      },
      description:
        "Pickup schedule and available address-specific categories. `Last-Modified` says when the provider gave it. An older schedule, sent while the provider fails, has a `Warning` header instead.",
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
    502: apiErrorResponse("Upstream provider error", {
      error: {
        code: "UPSTREAM_ERROR",
        message: "Provider request failed",
        provider: "trv",
      },
    }),
  },
  summary: "Get waste collection schedule",
  tags: ["Schedule"],
});

export function buildScheduleResponse(
  provider: string,
  pickups: WastePickup[]
) {
  return {
    categories: [
      ...new Set(pickups.flatMap((pickup) => pickup.categories)),
    ].sort(),
    pickups,
    provider,
  };
}

const NOT_HEADER_TEXT_RE = /[^\x20-\x7e]|["\\]/g;
const MAX_WARNING = 200;

/**
 * Says when the provider gave this schedule. An old schedule, shown because the
 * provider fails now, has the reason in place of a time.
 */
export function originHeaders(pickups: WastePickup[]): Record<string, string> {
  const origin = originOf(pickups);
  // Without it, a browser may keep an answer that has Last-Modified.
  const headers = { "Cache-Control": "no-cache" };
  if (!origin) {
    return headers;
  }
  if ("fetchedAt" in origin) {
    const time = new Date(origin.fetchedAt).toUTCString();
    return { ...headers, "Last-Modified": time };
  }
  const reason = origin.error
    .replace(NOT_HEADER_TEXT_RE, "?")
    .slice(0, MAX_WARNING);
  return { ...headers, Warning: `111 - "${reason}"` };
}

app.openapi(route, async (c) => {
  const { provider: providerId, locationId } = c.req.valid("query");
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

  try {
    const pickups = await provider.getPickups(locationId);
    return c.json(
      buildScheduleResponse(providerId, pickups),
      200,
      originHeaders(pickups)
    );
  } catch (err) {
    return c.json(
      {
        error: {
          code: "UPSTREAM_ERROR",
          message:
            err instanceof Error ? err.message : "Provider request failed",
          provider: providerId,
        },
      },
      // biome-ignore lint/suspicious/noExplicitAny: OpenAPI route typing limitation
      502 as any
    );
  }
});

export { app as scheduleRoute };
