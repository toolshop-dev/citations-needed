import { describe, expect, it } from "vitest"
import { MAX_SCORED_CHARACTERS, MIN_PASSWORD_LENGTH, MIN_SCORE, canSubmitPassword, strengthLevel } from "@/lib/password-strength"

// A password zxcvbn scores 4 and that is 10 or more characters long.
const STRONG = "correct-horse-battery-staple-9Q"

describe("the rule the screen and the server share", () => {
  it("is a length of at least 10 and a zxcvbn score of at least 3", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(10)
    expect(MIN_SCORE).toBe(3)
  })
})

describe("strengthLevel (criterion 4: five levels from the zxcvbn score)", () => {
  it("names each zxcvbn score 0 to 4 as the pen does", () => {
    expect(strengthLevel("")).toEqual({ score: 0, label: "Too weak" })
    expect(strengthLevel(STRONG)).toEqual({ score: 4, label: "Very strong" })
  })

  it("labels a score of 1 Weak, 2 Fair and 3 Strong", () => {
    const byScore = new Map<number, string>()
    for (const password of ["password12", "Sunshine2024", "horse battery"]) {
      const level = strengthLevel(password)
      byScore.set(level.score, level.label)
    }
    expect(byScore.get(1)).toBe("Weak")
    expect(byScore.get(2)).toBe("Fair")
    expect(byScore.get(3)).toBe("Strong")
  })
})

describe("canSubmitPassword (criterion 3: the submit rule)", () => {
  it("accepts a password of 10 or more characters, a score of 3 or 4, and a matching confirmation", () => {
    expect(canSubmitPassword(STRONG, STRONG)).toBe(true)
  })

  it("refuses a password under 10 characters, even a strong one", () => {
    expect(canSubmitPassword("Zq8!vT2#k", "Zq8!vT2#k")).toBe(false)
  })

  it("refuses a weak password (score under 3), even at 10 characters or more", () => {
    expect(canSubmitPassword("password12", "password12")).toBe(false)
    expect(canSubmitPassword("aaaaaaaaaaaa", "aaaaaaaaaaaa")).toBe(false)
  })

  it("refuses a confirmation that does not match", () => {
    expect(canSubmitPassword(STRONG, `${STRONG}x`)).toBe(false)
  })

  it("refuses an empty confirmation", () => {
    expect(canSubmitPassword(STRONG, "")).toBe(false)
  })
})

describe("the length counts characters, not UTF-16 code units", () => {
  // Five emoji: 5 characters, 10 UTF-16 code units.
  const FIVE_EMOJI = "\u{1F409}\u{1F984}\u{1F30B}\u{1F3B2}\u{1F680}"
  const TEN_EMOJI = FIVE_EMOJI.repeat(2)

  it("refuses five emoji (5 characters) under the 10-character rule", () => {
    expect(canSubmitPassword(FIVE_EMOJI, FIVE_EMOJI)).toBe(false)
  })

  it("does not refuse ten emoji (10 characters) for length", () => {
    // Ten emoji pass the length rule, so only the score decides.
    expect(canSubmitPassword(TEN_EMOJI, TEN_EMOJI)).toBe(strengthLevel(TEN_EMOJI).score >= MIN_SCORE)
  })
})

describe("the score uses the same 72-character prefix as the server", () => {
  it("pins MAX_SCORED_CHARACTERS to 72", () => {
    expect(MAX_SCORED_CHARACTERS).toBe(72)
  })

  it("refuses a 72-character weak prefix followed by a strong tail, as the server does", () => {
    const LONG = `${"a".repeat(72)}${STRONG}`
    expect(LONG.length).toBe(103)
    expect(canSubmitPassword(LONG, LONG)).toBe(false)
    expect(strengthLevel(LONG).score).toBe(0)
  })

  it("agrees with the server on a few inputs, long ones included", () => {
    // Expected results are the server's (server/test/password-reset.test.ts): passwordProblem undefined = accepted.
    const cases: Array<[string, boolean]> = [
      [STRONG, true],
      ["Zq8!vT2#k", false],
      ["password12", false],
      [`${"a".repeat(72)}${STRONG}`, false],
      [`${STRONG}${"x".repeat(100)}`, true],
    ]
    for (const [password, accepted] of cases) {
      expect(canSubmitPassword(password, password), password).toBe(accepted)
    }
  })
})
