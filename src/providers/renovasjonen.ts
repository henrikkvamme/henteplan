import { parse as parseHtml } from "node-html-parser";
import { normalizePickups } from "../fractions/classifier";
import { withFallback } from "./cache";
import type { AddressMatch, ProviderMeta, WasteProvider } from "./types";

interface RenovasjonenAddress {
  adresse: string;
  bNr: number;
  gNr: number;
  id: string;
  kommune: string;
  kommuneNr: string;
  sNr: number;
}

const MONTH_RE = /^(\d{1,2})-(\d{4})$/;
const DAY_RE = /(\d{1,2})\.\d{1,2}/;

export function parseRenovasjonenCalendarHtml(
  html: string
): Array<{ date: string; fraction: string; fractionId: string }> {
  // One table body per month, named "1-2027".
  return parseHtml(html)
    .querySelectorAll("tbody[data-month]")
    .flatMap((body) => {
      const [, month = "", year] =
        body.getAttribute("data-month")?.match(MONTH_RE) ?? [];
      return body.querySelectorAll("tr.waste-calendar__item").flatMap((row) => {
        const day = row.querySelector("td")?.text.match(DAY_RE)?.[1];
        if (!(year && day)) {
          return [];
        }
        return row.querySelectorAll("img").map((img) => {
          const fraction = img.getAttribute("title") ?? "Ukjent";
          return {
            date: `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`,
            fraction,
            fractionId: fraction.toLowerCase().replace(/\s+/g, "-"),
          };
        });
      });
    });
}

const meta: ProviderMeta = {
  id: "renovasjonen",
  name: "Renovasjonen IKS",
  website: "https://renovasjonen.no",
  coverageAreas: ["Stavanger", "Sandnes"],
  postalRanges: [
    [4000, 4099],
    [4300, 4399],
  ],
};

async function searchAddress(query: string): Promise<AddressMatch[]> {
  const results: AddressMatch[] = [];

  // Stavanger
  const stUrl = `https://www.stavanger.kommune.no/api/renovasjonservice/GroupedAddressSearch?address=${encodeURIComponent(query)}`;
  const stRes = await fetch(stUrl);
  if (stRes.ok) {
    const stData = (await stRes.json()) as RenovasjonenAddress[];
    for (const a of stData) {
      results.push({
        locationId: `stavanger|${a.id}|${a.gNr}|${a.bNr}|${a.sNr}|${a.kommuneNr}`,
        label: `${a.adresse}, ${a.kommune.replace(" kommune", "")}`,
      });
    }
  }

  // Sandnes
  const snUrl = `https://www.hentavfall.no/api/renovasjonservice/AddressSearch?address=${encodeURIComponent(query)}&municipalityId=1108`;
  const snRes = await fetch(snUrl);
  if (snRes.ok) {
    const snJson = (await snRes.json()) as {
      Result: RenovasjonenAddress[];
    };
    for (const a of snJson.Result ?? []) {
      results.push({
        locationId: `sandnes|${a.id}|${a.gNr}|${a.bNr}|${a.sNr}`,
        label: `${a.adresse}, Sandnes`,
      });
    }
  }

  const failed = [stRes, snRes].find((res) => !res.ok);
  if (results.length === 0 && failed) {
    throw new Error(`Renovasjonen address search failed: ${failed.status}`);
  }
  return results;
}

function getPickups(locationId: string) {
  return withFallback(`renovasjonen:${locationId}`, async () => {
    // Ids from before 2027 end without the municipality.
    const [variant, uuid, gNr, bNr, sNr, kommuneNr = "1103"] =
      locationId.split("|");

    let calendarUrl: string;
    if (variant === "sandnes") {
      calendarUrl = `https://www.hentavfall.no/rogaland/sandnes/tommekalender/show?id=${encodeURIComponent(uuid ?? "")}&municipality=${encodeURIComponent("Sandnes kommune 2020")}&gnumber=${gNr}&bnumber=${bNr}&snumber=${sNr}`;
    } else {
      calendarUrl = `https://www.stavanger.kommune.no/renovasjon-og-miljo/tommekalender/finn-kalender/show?id=${encodeURIComponent(uuid ?? "")}&municipality=${kommuneNr}&gnumber=${gNr}&bnumber=${bNr}&snumber=${sNr}`;
    }

    const res = await fetch(calendarUrl);
    if (!res.ok) {
      throw new Error(`Renovasjonen calendar fetch failed: ${res.status}`);
    }
    const html = await res.text();

    const today = new Date().toISOString().slice(0, 10);
    const pickups = normalizePickups(
      "renovasjonen",
      parseRenovasjonenCalendarHtml(html).filter((p) => p.date >= today)
    );

    pickups.sort((a, b) => a.date.localeCompare(b.date));
    return pickups;
  });
}

export const renovasjonenProvider: WasteProvider = {
  id: "renovasjonen",
  meta,
  searchAddress,
  getPickups,
};
