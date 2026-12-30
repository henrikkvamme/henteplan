import { withoutPlace } from "../addresses/house";
import type { AddressMatch, WasteProvider } from "./types";

/**
 * Most providers find nothing when a town follows the house number. They get
 * the query without it when the full one has no match.
 */
export async function searchProvider(
  provider: WasteProvider,
  query: string
): Promise<AddressMatch[]> {
  const matches = await provider.searchAddress(query);
  const short = withoutPlace(query);
  return matches.length > 0 || short === query
    ? matches
    : provider.searchAddress(short);
}
