import { expect, test } from "bun:test";
import { parseRfdPage } from "@/providers/rfd";

const item = "navigationlist__item  navigationlist__item--pickup";
const list = (name: string, date: string) =>
  `<ul class="navigationlist  navigationlist--pickup">
    <li class="${item}  navigationlist__item--title"><img alt=""><span>${name}</span></li>
    <li class="${item}">${date}</li>
  </ul>`;

test("RfD reads the fraction and written dates from each list", () => {
  expect(
    parseRfdPage(
      list("Restavfall", "Mandag 4. januar 2027") +
        list("Glass- og metallemballasje", "Mandag 26. april 2027")
    )
  ).toEqual([
    { date: "2027-01-04", fraction: "Restavfall", fractionId: "3" },
    {
      date: "2027-04-26",
      fraction: "Glass- og metallemballasje",
      fractionId: "4",
    },
  ]);
});
