import { parse as parseHtml } from "node-html-parser";
import { normalizePickups } from "../fractions/classifier";
import { withFallback } from "./cache";
import type { AddressMatch, ProviderMeta, WasteProvider } from "./types";

const RFD = "https://www.rfd.no";

// The ids that RfD used before December 2026. Calendar subscriptions key their
// events on them, so they stay.
const FRACTION_IDS: Record<string, string> = {
  matavfall: "1",
  papiravfall: "2",
  restavfall: "3",
  "glass- og metallemballasje": "4",
  plastemballasje: "7",
};

interface RfdSuggestion {
  city: string;
  label: string;
  number: string;
  postalCode: string;
  street: string;
}

const meta: ProviderMeta = {
  id: "rfd",
  name: "RfD",
  website: "https://rfd.no",
  coverageAreas: ["Drammen", "Lier", "Øvre Eiker", "Modum"],
  postalRanges: [[3000, 3099]],
};

async function suggestions(query: string): Promise<RfdSuggestion[]> {
  const url = `${RFD}/_/com.enonic.app.rfd:collectionDaySearch?q=${encodeURIComponent(query)}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`RfD address search failed: ${res.status}`);
  }
  const { suggestions: found, type } = (await res.json()) as {
    suggestions: RfdSuggestion[];
    type: string;
  };
  return type === "address" ? found : [];
}

async function searchAddress(query: string): Promise<AddressMatch[]> {
  const found = await suggestions(query);
  return found.map(({ label, number, postalCode, street }) => ({
    label,
    locationId: [street, number, postalCode].join("|"),
  }));
}

/** Old ids are "region|street code|street|number|letter", without a postcode. */
async function addressOf(locationId: string): Promise<string[]> {
  const parts = locationId.split("|");
  if (parts.length === 3) {
    return parts;
  }
  const [, , street = "", number = "", letter = ""] = parts;
  const house = letter ? `${number} ${letter}` : number;
  const same = (await suggestions(`${street} ${house}`)).filter(
    (s) =>
      s.street.toLowerCase() === street.toLowerCase() &&
      s.number.toLowerCase() === house.toLowerCase()
  );
  const [only, other] = same;
  if (!only || other) {
    throw new Error("RfD: the old address id does not name one address");
  }
  return [only.street, only.number, only.postalCode];
}

export function parseRfdPage(
  html: string
): Array<{ date: string; fraction: string; fractionId: string }> {
  return parseHtml(html)
    .querySelectorAll("section.pickup")
    .flatMap((section) => {
      const fraction = section.querySelector(".pickup__title")?.text.trim();
      if (!fraction) {
        return [];
      }
      const slug = fraction.toLowerCase();
      return section.querySelectorAll("time").map((time) => ({
        date: (time.getAttribute("datetime") ?? "").slice(0, 10),
        fraction,
        fractionId: FRACTION_IDS[slug] ?? slug.replace(/\s+/gu, "-"),
      }));
    });
}

function getPickups(locationId: string) {
  return withFallback(`rfd:${locationId}`, async () => {
    const [gate = "", nr = "", postnr = ""] = await addressOf(locationId);
    // "utskrift" is the print view, which lists every known date.
    const params = new URLSearchParams({ gate, nr, postnr, utskrift: "1" });
    const res = await fetch(`${RFD}/?${params}`);
    if (!res.ok) {
      throw new Error(`RfD calendar fetch failed: ${res.status}`);
    }

    const today = new Date().toISOString().slice(0, 10);
    const pickups = normalizePickups(
      "rfd",
      parseRfdPage(await res.text()).filter((p) => p.date >= today)
    );

    pickups.sort((a, b) => a.date.localeCompare(b.date));
    return pickups;
  });
}

export const rfdProvider: WasteProvider = {
  id: "rfd",
  meta,
  searchAddress,
  getPickups,
};
