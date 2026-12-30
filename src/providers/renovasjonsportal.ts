interface Disposal {
  date: string;
  fraction: string;
  symbolId: string;
}

async function fetchYear(address: string, year: number): Promise<Disposal[]> {
  const res = await fetch(`${address}/year?calendarYear=${year}`);
  if (!res.ok) {
    throw new Error(`calendar fetch failed: ${res.status}`);
  }
  return (
    ((await res.json()) as { disposals: Disposal[] | null }).disposals ?? []
  );
}

/**
 * The portal answers for one calendar year. In December the next pickups are
 * in the next year, which may not be published yet: then this year is enough.
 */
export async function fetchYears(
  address: string,
  name: string,
  now = new Date()
): Promise<Disposal[]> {
  const year = now.getFullYear();
  const [current, next] = await Promise.allSettled([
    fetchYear(address, year),
    fetchYear(address, year + 1),
  ]);
  if (current.status === "rejected") {
    throw new Error(`${name} ${(current.reason as Error).message}`);
  }
  return [...current.value, ...(next.status === "fulfilled" ? next.value : [])];
}
