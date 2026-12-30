export const MONTHS: Record<string, string> = {
  januar: "01",
  februar: "02",
  mars: "03",
  april: "04",
  mai: "05",
  juni: "06",
  juli: "07",
  august: "08",
  september: "09",
  oktober: "10",
  november: "11",
  desember: "12",
};

/**
 * The ISO date of a day and month without a year, in the year that puts it
 * closest to now. In December, "12. januar" is in the next year.
 */
export function nearestDate(month: string, day: string, now: Date): string {
  const year = now.getUTCFullYear();
  const distance = (candidate: number) =>
    Math.abs(
      Date.parse(`${candidate}-${month}-${day}T12:00:00Z`) - now.getTime()
    );
  const [closest = year] = [year - 1, year, year + 1].sort(
    (a, b) => distance(a) - distance(b)
  );
  return `${closest}-${month}-${day}`;
}
