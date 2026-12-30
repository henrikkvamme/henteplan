import type { AddressMatch } from "../providers/types";

export interface House {
  letter: string;
  number: string;
  /** What follows the house number, such as the town. */
  place: string;
  street: string;
}

const POSTCODE_RE = /^\d{4}\s+/u;
const HOUSE_RE =
  /^(.*?\p{L}.*?)\s*(\d+)(?:\s*([a-zæøå])(?![\p{L}\d]))?[\s,]*(.*)$/iu;
const TRAILING_RE = /[\s,]+$/u;
const ROAD_RE = /ve[iyg](?:en)?(?!\p{L})/gu;
const STREET_RE = /(?:gat[ea]n?|gt)(?!\p{L})/gu;

/**
 * Folds the spellings that registers disagree on, such as "allé" and "Alle" or
 * "veien" and "vegen". The letters æ, ø and å stay.
 */
export function foldAccents(text: string): string {
  return text
    .normalize("NFD")
    .replace(/(?<!a)[\u0300-\u036f]|(?<=a)(?!\u030a)[\u0300-\u036f]/giu, "")
    .normalize("NFC");
}

const comparable = (text: string) =>
  foldAccents(text)
    .toLowerCase()
    .replace(/[^\p{L}\d]+/gu, " ")
    .replace(ROAD_RE, "veg")
    .replace(STREET_RE, "gate")
    .replace(/\s+/gu, "")
    .trim();

export function parseHouse(text: string): House | null {
  const found = text.trim().match(HOUSE_RE);
  if (!found) {
    return null;
  }
  const [, street = "", number = "", letter = "", place = ""] = found;
  return {
    letter: letter.toLowerCase(),
    number: String(Number(number)),
    place: place.trim(),
    street: street.trim(),
  };
}

/** The street and house number of a query, without the town after them. */
export function withoutPlace(query: string): string {
  const house = parseHouse(query);
  if (!house?.place) {
    return query;
  }
  const end = query.trim().length - house.place.length;
  return query.trim().slice(0, end).replace(TRAILING_RE, "");
}

type Closeness = 0 | 1 | 2;

function closeness(asked: House, label: string): Closeness {
  const found = parseHouse(label);
  if (
    !found ||
    found.number !== asked.number ||
    comparable(found.street) !== comparable(asked.street)
  ) {
    return 0;
  }
  return found.letter === asked.letter ? 2 : 1;
}

/** Puts the house that was asked for first, in the town that was asked for. Leaves the rest in their order. */
export function closestFirst<Match extends AddressMatch>(
  query: string,
  matches: Match[]
): Match[] {
  const asked = parseHouse(query);
  if (!asked) {
    return matches;
  }
  const place = asked.place.toLowerCase().replace(POSTCODE_RE, "");
  const rank = new Map(
    matches.map((m) => {
      const near = closeness(asked, m.label);
      const local = place !== "" && m.label.toLowerCase().includes(place);
      return [m, near > 0 && local ? near + 0.5 : near];
    })
  );
  return [...matches].sort((a, b) => (rank.get(b) ?? 0) - (rank.get(a) ?? 0));
}

const inPlace = (matches: AddressMatch[], place: string) => {
  const name = place.trim().toLowerCase();
  if (!name) {
    return matches;
  }
  return matches.filter((m) => m.label.toLowerCase().includes(name));
};

/**
 * The matches a person can mean by this address: the exact house, else the
 * lettered entrances of the same number. Never a neighbour. When some labels
 * name one of the places, only those stay.
 */
export function sameHouse<Match extends AddressMatch>(
  query: string,
  matches: Match[],
  places: string[] = []
): Match[] {
  const asked = parseHouse(query);
  if (!asked) {
    return [];
  }
  const near = matches.filter((m) => closeness(asked, m.label) > 0);
  const local =
    places
      .filter((place) => place.trim())
      .map((place) => inPlace(near, place) as Match[])
      .find((found) => found.length > 0) ?? near;
  const exact = local.filter((m) => closeness(asked, m.label) === 2);
  return exact.length > 0 ? exact : local;
}
