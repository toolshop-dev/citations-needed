// Day, month and year as the list shows a changed date, e.g. "8 Dec 2026".
export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
}
