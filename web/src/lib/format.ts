// Day, month and year as the list shows a changed date, e.g. "8 Dec 2026".
export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
}

// Day, month, year and time of a stored time, e.g. "8 Dec 2026, 10:00".
export function shortDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
}

// Where a model reply came from, as the screens say it: "From cache, saved <time>" or "Fresh call at <time>".
export function sourceText(source: { cached: boolean; calledAt: string }): string {
  return source.cached ? `From cache, saved ${shortDateTime(source.calledAt)}` : `Fresh call at ${shortDateTime(source.calledAt)}`
}
