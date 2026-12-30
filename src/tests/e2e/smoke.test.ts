import { afterAll, describe, expect, test } from "bun:test";
import { sameHouse } from "@/addresses/house";
import { getAllProviders, getProvider } from "@/providers/registry";
import { searchProvider } from "@/providers/search";
import { db } from "@/storage/database";
import {
  assertValidAddress,
  assertValidPickup,
  PROVIDER_FIXTURES,
} from "../setup";
import { type ProviderCall, withCalls } from "./capture";

// noinspection MagicNumber
const RETRY_DELAY_MS = 30 * 1000;
const PROVIDER_TIMEOUT = 3 * 60 * 1000; // noinspection MagicNumber

// Norkart refuses our calls until we have our own API key, so do not call it daily.
const SKIPPED = new Set(["norkart"]);

// CI checks only the providers that a change touches. It keeps every answer, so
// that a block message in a run that passed is seen too.
const ONLY = process.env.SMOKE_PROVIDERS?.split(",");

interface Attempt {
  /** What the provider answered. The daily run keeps the bodies only of a failed attempt. */
  calls: ProviderCall[];
  failures: string[];
  passed: number;
  total: number;
}

const report: Record<string, { addresses: string[]; attempts: Attempt[] }> = {};

afterAll(async () => {
  if (process.env.SMOKE_REPORT) {
    await Bun.write(process.env.SMOKE_REPORT, JSON.stringify(report));
  }
});

interface AddressTestResult {
  error?: string;
  pickups: number;
  query: string;
}

async function testAddress(
  provider: NonNullable<ReturnType<typeof getProvider>>,
  query: string
): Promise<AddressTestResult> {
  try {
    const [house] = sameHouse(query, await searchProvider(provider, query));
    if (!house) {
      return { error: "the house was not found", pickups: 0, query };
    }
    assertValidAddress(house as unknown as Record<string, unknown>);

    const pickups = await provider.getPickups(house.locationId);
    for (const pickup of pickups) {
      assertValidPickup(pickup as unknown as Record<string, unknown>);
    }
    return { pickups: pickups.length, query };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : String(err),
      pickups: 0,
      query,
    };
  }
}

/** One provider is down when no address gives a date, also without an error. */
async function testProvider(
  providerId: string,
  addresses: string[]
): Promise<Attempt> {
  const provider = getProvider(providerId);
  if (!provider) {
    throw new Error(`Provider ${providerId} not found in registry`);
  }
  const { calls, result: results } = await withCalls(() =>
    Promise.all(addresses.map((query) => testAddress(provider, query)))
  );
  const failures = results
    .filter((r) => r.error)
    .map((r) => `  - "${r.query}": ${r.error}`);
  if (results.every((r) => r.pickups === 0)) {
    failures.push("  - no address has an upcoming pickup");
  }
  const passed = results.filter((r) => !r.error).length;
  const attempt = {
    calls:
      ONLY || failures.length > 0
        ? calls
        : calls.map((c) => ({ ...c, body: "" })),
    failures,
    passed: results.some((r) => r.pickups > 0) ? passed : 0,
    total: results.length,
  };
  report[providerId]?.attempts.push(attempt);
  return attempt;
}

test("every provider has test addresses", () => {
  expect(Object.keys(PROVIDER_FIXTURES).sort()).toEqual(
    getAllProviders()
      .map((p) => p.id)
      .sort()
  );
});

describe("providers", () => {
  for (const [providerId, addresses] of Object.entries(PROVIDER_FIXTURES)) {
    if (SKIPPED.has(providerId) || ONLY?.includes(providerId) === false) {
      test.skip(providerId, () => undefined);
      continue;
    }
    test.concurrent(
      providerId,
      async () => {
        report[providerId] = { addresses, attempts: [] };
        let result = await testProvider(providerId, addresses);
        if (result.failures.length > 0) {
          console.warn(
            `${providerId} failed, trying again in 30 seconds:\n${result.failures.join("\n")}`
          );
          await Bun.sleep(RETRY_DELAY_MS);
          // Else an empty schedule comes from the cache, not from the provider.
          db.prepare("DELETE FROM cache WHERE key LIKE ?1").run(
            `${providerId}:%`
          );
          result = await testProvider(providerId, addresses);
        }
        console.log(
          `[status] provider=${providerId} passed=${result.passed} total=${result.total}`
        );
        if (result.failures.length > 0) {
          throw new Error(`${providerId}:\n${result.failures.join("\n")}`);
        }
      },
      PROVIDER_TIMEOUT
    );
  }
});
