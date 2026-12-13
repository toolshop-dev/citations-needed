// The new-password rule and the strength level the meter shows. The score is zxcvbn's, from 0 (too weak) to 4
// (very strong). The server applies the same length and score rule (server/src/password-reset.ts).
import zxcvbn from "zxcvbn"

export const MIN_PASSWORD_LENGTH = 10
export const MIN_SCORE = 3
// Only this many leading characters are scored, as on the server (server/src/password-reset.ts). The length rule
// counts the whole password. Both sides count characters (code points), not UTF-16 code units.
export const MAX_SCORED_CHARACTERS = 72

export type StrengthScore = 0 | 1 | 2 | 3 | 4

export const STRENGTH_LABELS: Record<StrengthScore, string> = {
  0: "Too weak",
  1: "Weak",
  2: "Fair",
  3: "Strong",
  4: "Very strong",
}

/** The number of characters in the password, counting an emoji or other astral character as one. */
export function passwordLength(password: string): number {
  return Array.from(password).length
}

export function strengthLevel(password: string): { score: StrengthScore; label: string } {
  const scored = Array.from(password).slice(0, MAX_SCORED_CHARACTERS).join("")
  const score = zxcvbn(scored).score as StrengthScore
  return { score, label: STRENGTH_LABELS[score] }
}

/** True when the password is long enough and strong enough, and the confirmation repeats it exactly. */
export function canSubmitPassword(password: string, confirmation: string): boolean {
  return passwordLength(password) >= MIN_PASSWORD_LENGTH && strengthLevel(password).score >= MIN_SCORE && password === confirmation
}
