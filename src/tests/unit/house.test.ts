import { describe, expect, test } from "bun:test";
import {
  closestFirst,
  foldAccents,
  parseHouse,
  sameHouse,
  withoutPlace,
} from "@/addresses/house";

const matches = (...names: string[]) =>
  names.map((label) => ({ label, locationId: label }));
const labels = (found: { label: string }[]) => found.map((m) => m.label);

describe("foldAccents", () => {
  test("drops accents but keeps the Norwegian letters", () => {
    expect(foldAccents("Lade allé")).toBe("Lade alle");
    expect(foldAccents("Kringsjå Ås Øvre Ærlig")).toBe(
      "Kringsjå Ås Øvre Ærlig"
    );
    expect(foldAccents("Kringsjå".normalize("NFD"))).toBe("Kringsjå");
  });
});

describe("parseHouse", () => {
  test.each([
    ["Storgata 1", "Storgata", "1", "", ""],
    ["Storgata 1 A", "Storgata", "1", "a", ""],
    ["Storgata 12b, 0155 Oslo", "Storgata", "12", "b", "0155 Oslo"],
    ["Storgata 1 Hamar", "Storgata", "1", "", "Hamar"],
    ["17. mai gate 3 Oslo", "17. mai gate", "3", "", "Oslo"],
  ])("reads %s", (text, street, number, letter, place) => {
    expect(parseHouse(text)).toEqual({ letter, number, place, street });
  });

  test("has no house without a number", () => {
    expect(parseHouse("Storgata")).toBeNull();
  });
});

describe("withoutPlace", () => {
  test.each([
    ["Storgata 1 Hamar", "Storgata 1"],
    ["Storgata 1 B, 0155 Oslo", "Storgata 1 B"],
    ["Storgata 1", "Storgata 1"],
    ["Storgata", "Storgata"],
  ])("%s", (query, expected) => {
    expect(withoutPlace(query)).toBe(expected);
  });
});

describe("closestFirst", () => {
  test("puts the asked house and town first and keeps every match", () => {
    expect(
      labels(
        closestFirst(
          "Storgata 2 Sandnes",
          matches(
            "Storgata 20, Sandnes",
            "Storgata 2 A, Sandnes",
            "Storgata 2, Stavanger",
            "Storgata 2, Sandnes"
          )
        )
      )
    ).toEqual([
      "Storgata 2, Sandnes",
      "Storgata 2, Stavanger",
      "Storgata 2 A, Sandnes",
      "Storgata 20, Sandnes",
    ]);
  });
});

describe("sameHouse", () => {
  test("never gives a neighbour", () => {
    expect(
      sameHouse("Jonsvannsveien 82", matches("Jonsvannsveien 821"))
    ).toEqual([]);
  });

  test("accepts another spelling of the road", () => {
    expect(
      labels(sameHouse("Kringsjåveien 2A", matches("Kringsjåvegen 2 A")))
    ).toEqual(["Kringsjåvegen 2 A"]);
  });

  test("gives the entrances when the house itself is missing", () => {
    expect(
      labels(
        sameHouse(
          "Kringsjåveien 2",
          matches("Kringsjåvegen 2 A", "Kringsjåvegen 2 B", "Kringsjåvegen 20")
        )
      )
    ).toEqual(["Kringsjåvegen 2 A", "Kringsjåvegen 2 B"]);
  });

  test("keeps the named town", () => {
    expect(
      labels(
        sameHouse(
          "Storgata 2",
          matches("Storgata 2, Stavanger", "Storgata 2, Sandnes"),
          ["Sandnes"]
        )
      )
    ).toEqual(["Storgata 2, Sandnes"]);
  });
});
