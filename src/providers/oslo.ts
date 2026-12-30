import { normalizePickups } from "../fractions/classifier";
import { withFallback } from "./cache";
import type { AddressMatch, ProviderMeta, WasteProvider } from "./types";

interface OsloService {
  Fraksjon: { Id: number; Tekst: string };
  Hyppighet: string | { Tekst: string };
  TommeDato: string;
}

interface OsloHouse {
  Bokstav: string;
  HentePunkts: { Tjenester: OsloService[] }[];
}

type OsloResult = OsloHouse | OsloService;

// Oslo sends this date while it does not know the next pickup.
const UNKNOWN_DATE = "01.01.0001";

/** The services of the house itself. Oslo also sends other entrances. */
export function osloServices(
  result: OsloResult[],
  letter: string
): OsloService[] {
  const houses = result.filter((r): r is OsloHouse => "HentePunkts" in r);
  const own = houses.filter(
    (h) => (h.Bokstav ?? "").toLowerCase() === letter.toLowerCase()
  );
  return [
    ...result.filter((r): r is OsloService => "Fraksjon" in r),
    ...(own.length > 0 ? own : houses).flatMap((h) =>
      h.HentePunkts.flatMap((point) => point.Tjenester)
    ),
  ].filter((s) => s.Fraksjon && s.TommeDato && s.TommeDato !== UNKNOWN_DATE);
}

interface GeonorgeAddress {
  adressekode: number;
  adressenavn: string;
  bokstav?: string;
  kommunenavn: string;
  kommunenummer: string;
  nummer: number;
  postnummer: string;
  poststed: string;
}

interface GeonorgeResponse {
  adresser: GeonorgeAddress[];
}

function parseOsloDate(dateStr: string): string {
  const [day, month, year] = dateStr.split(".");
  return `${year}-${month}-${day}`;
}

const OSLO_FREQ_RE = /(\d+)\.\s*uke/;

// noinspection MagicNumber
function generateOsloDates(nextDateIso: string, frequency: string): string[] {
  const dates: string[] = [nextDateIso];
  const start = new Date(nextDateIso);

  const weekMatch = frequency.match(OSLO_FREQ_RE);
  let intervalWeeks: number;
  if (weekMatch) {
    intervalWeeks = Number(weekMatch[1]);
  } else if (frequency.toLowerCase().includes("uke")) {
    intervalWeeks = 1;
  } else {
    intervalWeeks = 2;
  }

  const intervalMs = intervalWeeks * 7 * 24 * 60 * 60 * 1000;
  const sixMonthsMs = 180 * 24 * 60 * 60 * 1000;
  const endDate = Date.now() + sixMonthsMs;

  let current = start.getTime() + intervalMs;
  while (current <= endDate) {
    dates.push(new Date(current).toISOString().slice(0, 10));
    current += intervalMs;
  }

  return dates;
}

const meta: ProviderMeta = {
  id: "oslo",
  name: "Oslo Kommune",
  website: "https://oslo.kommune.no",
  coverageAreas: ["Oslo"],
  postalRanges: [[1, 1299]],
};

async function searchAddress(query: string): Promise<AddressMatch[]> {
  const params = new URLSearchParams({
    sok: query,
    kommunenummer: "0301",
    filtrer:
      "adresser.kommunenummer,adresser.adressenavn,adresser.adressekode,adresser.nummer,adresser.bokstav,adresser.kommunenavn,adresser.postnummer,adresser.poststed",
  });
  const res = await fetch(
    `https://ws.geonorge.no/adresser/v1/sok?${params.toString()}`
  );
  if (!res.ok) {
    throw new Error(`Oslo address search failed: ${res.status}`);
  }
  const data = (await res.json()) as GeonorgeResponse;
  return data.adresser.map((a) => ({
    locationId: `${a.adressenavn}|${a.adressekode}|${a.nummer}|${a.bokstav ?? ""}`,
    label: `${a.adressenavn} ${a.nummer}${a.bokstav ?? ""}, ${a.postnummer} ${a.poststed}`,
  }));
}

function getPickups(locationId: string) {
  return withFallback(`oslo:${locationId}`, async () => {
    const parts = locationId.split("|");
    const street = parts[0] ?? "";
    const streetId = parts[1] ?? "";
    const number = parts[2] ?? "";
    const letter = parts[3] ?? "";
    const params = new URLSearchParams({
      street,
      number,
      letter,
      street_id: streetId,
    });
    const res = await fetch(
      `https://www.oslo.kommune.no/actions/snap-lib-waste-complaint/search-by-address?${params.toString()}`
    );
    if (!res.ok) {
      throw new Error(`Oslo calendar fetch failed: ${res.status}`);
    }
    const body = (await res.json()) as OsloResult[] | { result: OsloResult[] };
    const services = osloServices(
      Array.isArray(body) ? body : body.result,
      letter
    );

    const today = new Date().toISOString().slice(0, 10);
    const pickups = normalizePickups(
      "oslo",
      services.flatMap((svc) => {
        const nextDateIso = parseOsloDate(svc.TommeDato);
        const dates = generateOsloDates(
          nextDateIso,
          typeof svc.Hyppighet === "string"
            ? svc.Hyppighet
            : svc.Hyppighet.Tekst
        );
        return dates
          .filter((d) => d >= today)
          .map((d) => ({
            date: d,
            fraction: svc.Fraksjon.Tekst,
            fractionId: String(svc.Fraksjon.Id),
          }));
      })
    );

    pickups.sort((a, b) => a.date.localeCompare(b.date));
    return pickups;
  });
}

export const osloProvider: WasteProvider = {
  id: "oslo",
  meta,
  searchAddress,
  getPickups,
};
