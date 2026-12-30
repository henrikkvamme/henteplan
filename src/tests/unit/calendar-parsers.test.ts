import { describe, expect, test } from "bun:test";
import { nearestDate } from "@/dates";
import { osloServices } from "@/providers/oslo";
import { parseRenovasjonenCalendarHtml } from "@/providers/renovasjonen";
import { parseRfdPage } from "@/providers/rfd";
import { trvPickups } from "@/providers/trv";

describe("nearestDate", () => {
  test("puts January after December in the next year", () => {
    const now = new Date("2026-12-30T12:00:00Z");
    expect(nearestDate("01", "04", now)).toBe("2027-01-04");
    expect(nearestDate("12", "31", now)).toBe("2026-12-31");
  });
});

test("Trondheim keeps the fraction ids that subscriptions know", () => {
  expect(
    trvPickups({
      months: [
        {
          collections: [
            {
              date: "2027-01-04",
              fractions: [
                { key: "matavfall", label: "Matavfall" },
                { key: "papp-og-papir", label: "Papp og papir" },
              ],
            },
          ],
        },
      ],
      name: "Testveien 1",
      status: "ok",
    })
  ).toEqual([
    { date: "2027-01-04", fraction: "Matavfall", fractionId: "3000" },
    {
      date: "2027-01-04",
      fraction: "Papp og papir",
      fractionId: "papp-og-papir",
    },
  ]);
});

test("Oslo drops unknown dates and other entrances", () => {
  const service = (TommeDato: string) => ({
    Fraksjon: { Id: 1, Tekst: "Restavfall" },
    Hyppighet: { Tekst: "1 gang pr. uke" },
    TommeDato,
  });
  const house = (Bokstav: string, ...dates: string[]) => ({
    Bokstav,
    HentePunkts: [{ Tjenester: dates.map(service) }],
  });
  expect(
    osloServices(
      [house("A", "05.01.2027"), house("B", "01.01.0001", "06.01.2027")],
      "b"
    ).map((s) => s.TommeDato)
  ).toEqual(["06.01.2027"]);
});

test("Drammen reads each list as one kind of waste", () => {
  expect(
    parseRfdPage(`<ul class="navigationlist navigationlist--pickup">
      <li class="navigationlist__item--title"><span>Matavfall</span></li>
      <li>Mandag 4. januar 2027</li><li>Mandag 18. januar 2027</li></ul>`)
  ).toEqual([
    { date: "2027-01-04", fraction: "Matavfall", fractionId: "1" },
    { date: "2027-01-18", fraction: "Matavfall", fractionId: "1" },
  ]);
});

test("Stavanger takes the year from each month", () => {
  const month = (id: string, day: string) =>
    `<tbody data-month="${id}"><tr class="waste-calendar__item"><td>${day}</td><td><img title="Mat"></td></tr></tbody>`;
  expect(
    parseRenovasjonenCalendarHtml(
      `<table>${month("12-2026", "30.12 - onsdag")}${month("1-2027", "06.01 - onsdag")}</table>`
    ).map((p) => p.date)
  ).toEqual(["2026-12-30", "2027-01-06"]);
});
