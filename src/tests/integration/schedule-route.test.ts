import { describe, expect, spyOn, test } from "bun:test";
import { withFallback } from "@/providers/cache";
import { getProvider } from "@/providers/registry";
import { db } from "@/storage/database";
import { app } from "../setup";

describe("GET /api/v1/schedule", () => {
  test("returns 400 for missing provider", async () => {
    const res = await app.request("/api/v1/schedule?locationId=123");
    expect(res.status).toBe(400);
  });

  test("returns 400 for missing locationId", async () => {
    const res = await app.request("/api/v1/schedule?provider=trv");
    expect(res.status).toBe(400);
  });

  test("returns 404 for unknown provider", async () => {
    const res = await app.request(
      "/api/v1/schedule?provider=nonexistent&locationId=123"
    );
    expect(res.status).toBe(404);

    const data = await res.json();
    expect(data.error).toBeDefined();
    expect(data.error.code).toBe("PROVIDER_NOT_FOUND");
  });

  test("says when the provider gave the schedule, but not for an old one", async () => {
    const trv = getProvider("trv");
    if (!trv) {
      throw new Error("trv is not registered");
    }
    const key = `test:route-${crypto.randomUUID()}`;
    const pickups = spyOn(trv, "getPickups");
    const get = () => app.request("/api/v1/schedule?provider=trv&locationId=1");

    pickups.mockImplementation(() =>
      withFallback(key, () => Promise.resolve([]))
    );
    const before = Math.floor(Date.now() / 1000) * 1000;
    const fresh = await get();
    expect(
      Date.parse(fresh.headers.get("last-modified") ?? "")
    ).toBeGreaterThanOrEqual(before);

    pickups.mockImplementation(() =>
      withFallback(key, () => Promise.reject(new Error("TRV failed: 503")))
    );
    db.prepare("UPDATE cache SET expires_at = 0 WHERE key = ?1").run(key);
    const old = await get();
    expect(old.status).toBe(200);
    expect(old.headers.get("last-modified")).toBeNull();
    expect(old.headers.get("warning")).toContain("503");
    pickups.mockRestore();
  });
});
