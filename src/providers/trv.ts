import { foldAccents } from "../addresses/house";
import { normalizePickups } from "../fractions/classifier";
import { withFallback } from "./cache";
import type { AddressMatch, ProviderMeta, WasteProvider } from "./types";

interface TrvAddressResult {
  adresse: string;
  id: string;
}

interface TrvPlan {
  months: {
    collections: {
      date: string;
      fractions: { key: string; label: string }[];
    }[];
  }[];
  name: string;
  status: "not_found" | "ok" | "unavailable";
}

const TRV = "https://trv.no/wp-json";

// The ids of the service that TRV closes in January 2027. Calendar
// subscriptions key their events on them, so they stay.
const FRACTION_IDS: Record<string, string> = {
  matavfall: "3000",
  restavfall: "9999",
};

const meta: ProviderMeta = {
  id: "trv",
  name: "Trondheim Renholdsverk",
  website: "https://trv.no",
  coverageAreas: ["Trondheim"],
  postalRanges: [[7000, 7099]],
};

async function searchAddress(query: string): Promise<AddressMatch[]> {
  // TRV writes "Lade Alle", not "Lade allé", but keeps æ, ø and å.
  const normalized = foldAccents(query);
  const url = `${TRV}/trv/v1/adresse-sok?s=${encodeURIComponent(normalized)}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`TRV address search failed: ${res.status}`);
  }
  const data = (await res.json()) as TrvAddressResult[];
  return data.map((item) => ({
    locationId: item.id,
    label: item.adresse,
  }));
}

async function fetchPlan(id: string): Promise<TrvPlan> {
  const res = await fetch(`${TRV}/trv/v1/tommeplan/${encodeURIComponent(id)}`);
  // An unknown id is a 404 with a normal answer.
  if (!(res.ok || res.status === 404)) {
    throw new Error(`TRV calendar fetch failed: ${res.status}`);
  }
  const plan = (await res.json()) as TrvPlan;
  if (plan.status !== "ok" && plan.status !== "not_found") {
    throw new Error("TRV calendar is unavailable");
  }
  return plan;
}

/** Finds the plan behind an id from the service that TRV replaced in 2026. */
async function planOfOldId(id: string): Promise<TrvPlan> {
  const res = await fetch(
    `${TRV}/wasteplan/v2/calendar/${encodeURIComponent(id)}`
  );
  const name = res.ok ? ((await res.json()) as { name?: string }).name : null;
  if (!name) {
    throw new Error("TRV does not know this address id");
  }
  const match = (await searchAddress(name)).find((m) => m.label === name);
  if (!match) {
    throw new Error("TRV has no new plan for this address");
  }
  return fetchPlan(match.locationId);
}

export function trvPickups(plan: TrvPlan) {
  return plan.months.flatMap((month) =>
    month.collections.flatMap(({ date, fractions }) =>
      fractions.map(({ key, label }) => ({
        date,
        fraction: label,
        fractionId: FRACTION_IDS[key] ?? key,
      }))
    )
  );
}

function getPickups(locationId: string) {
  return withFallback(`trv:${locationId}`, async () => {
    const current = await fetchPlan(locationId);
    const plan =
      current.status === "ok" ? current : await planOfOldId(locationId);

    const today = new Date().toISOString().slice(0, 10);
    return normalizePickups(
      "trv",
      trvPickups(plan).filter((p) => p.date >= today)
    );
  });
}

export const trvProvider: WasteProvider = {
  id: "trv",
  meta,
  searchAddress,
  getPickups,
};
