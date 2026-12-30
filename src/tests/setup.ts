import { expect } from "bun:test";
import { createApp } from "@/app";
import type { FractionCategory } from "@/providers/types";

export const app = createApp();

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;
const hexColorPattern = /^#[0-9a-fA-F]{6}$/;

export const VALID_CATEGORIES: Set<FractionCategory> = new Set([
  "food",
  "garden",
  "glass_metal",
  "hazardous",
  "other",
  "paper",
  "plastic",
  "residual",
]);

export function assertValidPickup(pickup: Record<string, unknown>) {
  expect(pickup).toHaveProperty("date");
  expect(pickup).toHaveProperty("fraction");
  expect(pickup).toHaveProperty("color");
  expect(pickup).toHaveProperty("category");
  expect(pickup).toHaveProperty("categories");

  // ISO date format YYYY-MM-DD
  expect(pickup.date).toMatch(isoDatePattern);
  // Non-empty fraction name
  expect(typeof pickup.fraction).toBe("string");
  expect((pickup.fraction as string).length).toBeGreaterThan(0);
  // Hex color
  expect(pickup.color).toMatch(hexColorPattern);
  // Valid category
  expect(VALID_CATEGORIES.has(pickup.category as FractionCategory)).toBe(true);
  expect(Array.isArray(pickup.categories)).toBe(true);
  expect((pickup.categories as FractionCategory[]).length).toBeGreaterThan(0);
  for (const category of pickup.categories as FractionCategory[]) {
    expect(VALID_CATEGORIES.has(category)).toBe(true);
  }
}

export function assertValidAddress(addr: Record<string, unknown>) {
  expect(addr).toHaveProperty("label");
  expect(addr).toHaveProperty("locationId");
  expect(typeof addr.label).toBe("string");
  expect((addr.label as string).length).toBeGreaterThan(0);
  expect(typeof addr.locationId).toBe("string");
  expect((addr.locationId as string).length).toBeGreaterThan(0);
}

// Homes, since shops and offices often have no bins of their own.
export const PROVIDER_FIXTURES: Record<string, string[]> = {
  trv: [
    "Byåsveien 101 Trondheim",
    "Lade allé 10",
    "Kringsjåveien 2 A",
    "Nardovegen 11",
  ],
  bir: ["Fanahammeren 10 Bergen", "Fanahammeren 10"],
  oslo: ["Holmenkollveien 60 Oslo", "Bogstadveien 30", "Maridalsveien 120"],
  norkart: [
    "Nansetgata 50 Larvik",
    "Gamlevegen 10 Kongsberg",
    "Bjørneveien 5 Kongsberg",
  ],
  avfallsor: ["Marviksveien 50 Kristiansand", "Slettheiveien 50"],
  him: ["Haraldsgata 2 Haugesund", "Haraldsgata 50", "Sørhauggata 100"],
  remidt: ["Hauggata 10 Kristiansund", "Hauggata 10"],
  fosen: ["Rådhusveien 5 Indre Fosen", "Rådhusveien 5", "Strandveien 5"],
  frevar: ["Mosseveien 260A Fredrikstad", "Ørmenåsen 12"],
  iris: ["Sjøgata 1 Bodø", "Sjøgata 1"],
  rfd: ["Konnerudgata 10 Drammen", "Konnerudgata 10"],
  renovasjonen: ["Madlaveien 50 Stavanger", "Langgata 50 Sandnes"],
  innherred: ["Kirkegata 3 Levanger", "Møllegata 1", "Sørvegen 1"],
};
