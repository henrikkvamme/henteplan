import { afterEach, describe, expect, test } from "bun:test";
import { scanCachedFractionLabels } from "@/fractions/classifier";
import { originOf, withFallback, withGenericFallback } from "@/providers/cache";
import type { WastePickup } from "@/providers/types";
import { originHeaders } from "@/routes/schedule";
import { db } from "@/storage/database";

afterEach(() => {
  db.exec("DELETE FROM cache");
});

const PICKUP: WastePickup = {
  categories: ["residual"],
  category: "residual",
  color: "#71717a",
  date: "2026-01-01",
  fraction: "Restavfall",
  fractionId: "residual",
};

describe("withFallback", () => {
  test("scans and upgrades existing schedule cache entries without exposing keys", () => {
    db.exec("INSERT INTO cache (key, data, expires_at) VALUES (?1, ?2, ?3)", [
      "test:private-location",
      JSON.stringify([
        {
          category: "other",
          color: "#a1a1aa",
          date: "2026-01-01",
          fraction: "Papir og plastemballasje",
          fractionId: "compound",
        },
      ]),
      Date.now() + 60_000,
    ]);

    expect(scanCachedFractionLabels()).toEqual({
      cacheEntries: 1,
      labels: 1,
      pickups: 1,
    });
    const stored = db
      .query<{ data: string }, []>(
        "SELECT data FROM cache WHERE key = 'test:private-location'"
      )
      .get();
    expect(JSON.parse(stored?.data ?? "[]")[0]).toMatchObject({
      categories: ["paper", "plastic"],
      category: "paper",
    });
  });

  test("upgrades cached singular-category pickups", async () => {
    db.exec("INSERT INTO cache (key, data, expires_at) VALUES (?1, ?2, ?3)", [
      "test:legacy",
      JSON.stringify([
        {
          category: "paper",
          color: "#3b82f6",
          date: "2026-01-01",
          fraction: "Papir og plastemballasje",
          fractionId: "legacy",
        },
      ]),
      Date.now() + 60_000,
    ]);

    const result = await withFallback("test:legacy", () =>
      Promise.reject(new Error("provider down"))
    );

    expect(result[0]).toMatchObject({
      categories: ["paper", "plastic"],
      category: "paper",
    });
  });

  test("caches successful fetch", async () => {
    let calls = 0;
    const fetcher = () => {
      calls += 1;
      return Promise.resolve([PICKUP]);
    };

    const first = await withFallback("test:1", fetcher);
    const second = await withFallback("test:1", fetcher);

    expect(first).toEqual(second);
    expect(calls).toBe(1);
  });

  test("returns stale data when fetcher throws after TTL expires", async () => {
    // Seed the cache
    await withFallback("test:stale", () => Promise.resolve([PICKUP]));

    // Expire the entry
    db.exec("UPDATE cache SET expires_at = ?1 WHERE key = 'test:stale'", [
      Date.now() - 1,
    ]);

    // Fetcher now fails
    const result = await withFallback("test:stale", () => {
      throw new Error("provider down");
    });

    expect(result).toEqual([PICKUP]);
  });

  test("throws when no stale data exists", () => {
    expect(
      withFallback("test:missing", () => {
        throw new Error("provider down");
      })
    ).rejects.toThrow("provider down");
  });
});

test("asks again soon when a house has no pickups", async () => {
  await withFallback("test:empty", () => Promise.resolve([]));
  const row = db
    .query<{ expires_at: number }, []>(
      "SELECT expires_at FROM cache WHERE key = 'test:empty'"
    )
    .get();
  expect(row?.expires_at).toBeLessThan(Date.now() + 6 * 60_000);
});

describe("withGenericFallback", () => {
  // noinspection MagicNumber
  const ttl = 60_000;

  test("caches successful fetch", async () => {
    let calls = 0;
    const fetcher = () => {
      calls += 1;
      return Promise.resolve(["a", "b"]);
    };

    const first = await withGenericFallback<string[]>("gen:1", ttl, fetcher);
    const second = await withGenericFallback<string[]>("gen:1", ttl, fetcher);

    expect(first).toEqual(second);
    expect(calls).toBe(1);
  });

  test("returns stale data when fetcher throws after TTL expires", async () => {
    const data = ["oslo", "bergen"];

    await withGenericFallback("gen:stale", ttl, () => Promise.resolve(data));

    db.exec("UPDATE cache SET expires_at = ?1 WHERE key = 'gen:stale'", [
      Date.now() - 1,
    ]);

    const result = await withGenericFallback<string[]>("gen:stale", ttl, () => {
      throw new Error("service down");
    });

    expect(result).toEqual(data);
  });

  test("throws when no stale data exists", () => {
    expect(
      withGenericFallback<string[]>("gen:missing", ttl, () => {
        throw new Error("service down");
      })
    ).rejects.toThrow("service down");
  });
});

describe("a row from an earlier build", () => {
  const seed = (key: string) =>
    db.exec("INSERT INTO cache (key, data, expires_at) VALUES (?1, ?2, ?3)", [
      key,
      JSON.stringify([PICKUP]),
      Date.now() + 60_000,
    ]);

  test("does not hide what the provider answers now", async () => {
    seed("test:build");
    const next = { ...PICKUP, date: "2026-01-08" };
    const result = await withFallback("test:build", () =>
      Promise.resolve([next])
    );
    expect(result).toEqual([next]);
    expect(originHeaders(result)["Last-Modified"]).toBeDefined();
  });

  test("replaces a row of this build too", async () => {
    await withFallback("test:overlap", () => Promise.resolve([PICKUP]));
    // The old container still runs for a moment and writes its own answer.
    db.exec("UPDATE cache SET expires_at = expires_at + 1");
    const next = { ...PICKUP, date: "2026-01-08" };
    expect(
      await withFallback("test:overlap", () => Promise.resolve([next]))
    ).toEqual([next]);
  });

  test("is the answer when the provider fails, and says so", async () => {
    seed("test:build-stale");
    const result = await withFallback("test:build-stale", () =>
      Promise.reject(new Error('Søk "feil": 403\r\nX-Bad: 1'))
    );
    expect(result).toEqual([PICKUP]);
    expect(originHeaders(result)).toEqual({
      "Cache-Control": "no-cache",
      Warning: '111 - "S?k ?feil?: 403??X-Bad: 1"',
    });
  });
});

test("keeps the time of the fetch while it serves the cached schedule", async () => {
  const fetcher = () => Promise.resolve([PICKUP]);
  const first = await withFallback("test:time", fetcher);
  await Bun.sleep(5);
  const second = await withFallback("test:time", fetcher);
  expect(second).not.toBe(first);
  expect(originOf(first)).toBeDefined();
  expect(originOf(second)).toEqual(originOf(first));
});
