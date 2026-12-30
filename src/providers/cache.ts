import { normalizePickups } from "../fractions/classifier";
import { db } from "../storage/database";
import type { WastePickup } from "./types";

// noinspection MagicNumber
const TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
// No pickups can also mean that the provider changed, so ask again soon.
const EMPTY_TTL_MS = 5 * 60 * 1000;

const stmtGet = db.prepare<{ data: string; expires_at: number }, [string]>(
  "SELECT data, expires_at FROM cache WHERE key = ?1"
);
const stmtUpsert = db.prepare(
  "INSERT OR REPLACE INTO cache (key, data, expires_at) VALUES (?1, ?2, ?3)"
);

function getRow(key: string) {
  return stmtGet.get(key);
}

function classifyCachedPickups(
  key: string,
  pickups: WastePickup[]
): WastePickup[] {
  const providerId = key.split(":", 1)[0] ?? "unknown";
  // A house with several bins of one kind gets the same pickup more than once.
  const unique = new Map(pickups.map((p) => [`${p.date}/${p.fractionId}`, p]));
  return normalizePickups(providerId, [...unique.values()]);
}

export async function withFallback(
  key: string,
  fetcher: () => Promise<WastePickup[]>
): Promise<WastePickup[]> {
  const row = getRow(key);
  if (row && row.expires_at > Date.now()) {
    return classifyCachedPickups(key, JSON.parse(row.data) as WastePickup[]);
  }

  try {
    const data = await fetcher();
    const classified = classifyCachedPickups(key, data);
    const ttl = classified.length > 0 ? TTL_MS : EMPTY_TTL_MS;
    stmtUpsert.run(key, JSON.stringify(classified), Date.now() + ttl);
    return classified;
  } catch (err) {
    if (row) {
      console.warn(
        `[cache] Serving stale data for ${key} (expired ${new Date(row.expires_at).toISOString()})`
      );
      return classifyCachedPickups(key, JSON.parse(row.data) as WastePickup[]);
    }
    throw err;
  }
}

export async function withGenericFallback<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>
): Promise<T> {
  const row = getRow(key);
  if (row && row.expires_at > Date.now()) {
    return JSON.parse(row.data) as T;
  }

  try {
    const data = await fetcher();
    stmtUpsert.run(key, JSON.stringify(data), Date.now() + ttlMs);
    return data;
  } catch (err) {
    if (row) {
      console.warn(
        `[cache] Serving stale data for ${key} (expired ${new Date(row.expires_at).toISOString()})`
      );
      return JSON.parse(row.data) as T;
    }
    throw err;
  }
}
