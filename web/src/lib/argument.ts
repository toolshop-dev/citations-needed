export const UNTITLED_ARGUMENT = "Untitled argument"

// The first non-blank line of the argument text, trimmed. Used as the row title.
export function firstLine(text: string): string {
  const line = text.split("\n").map((l) => l.trim()).find((l) => l.length > 0)
  return line ?? UNTITLED_ARGUMENT
}
