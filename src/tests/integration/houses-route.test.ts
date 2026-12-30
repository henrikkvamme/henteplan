import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { getProvider } from "@/providers/registry";
import { app } from "../setup";

const trv = getProvider("trv");
if (!trv) {
  throw new Error("trv is not registered");
}
const search = spyOn(trv, "searchAddress");
const match = (label: string) => ({ label, locationId: label });

const houses = async (q: string) => {
  const params = new URLSearchParams({ city: "Trondheim", provider: "trv", q });
  const res = await app.request(`/api/internal/houses?${params}`);
  return { body: await res.json(), status: res.status };
};

afterEach(() => search.mockReset());

describe("GET /api/internal/houses", () => {
  test("searches again without the town and leaves out neighbours", async () => {
    search.mockImplementation((q) =>
      Promise.resolve(
        q === "Testveien 82"
          ? [match("Testveien 821"), match("Testvegen 82")]
          : []
      )
    );
    expect(await houses("Testveien 82")).toEqual({
      body: { results: [match("Testvegen 82")] },
      status: 200,
    });
  });

  test("tells a failing provider from an unknown house", async () => {
    search.mockRejectedValue(new Error("down"));
    expect((await houses("Testveien 82")).status).toBe(502);
  });

  test("rejects an unknown provider", async () => {
    const res = await app.request("/api/internal/houses?provider=x&q=Test");
    expect(res.status).toBe(400);
  });
});
