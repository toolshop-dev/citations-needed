// Stored and OpenAlex URLs become links only when they are http or https. A javascript: or data: URL
// returns undefined, and the caller renders the title as plain text.
export function safeHref(url: string | null | undefined): string | undefined {
  if (!url) return undefined
  try {
    const parsed = new URL(url)
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? url : undefined
  } catch {
    return undefined
  }
}
