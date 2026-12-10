// Removes secrets from text before it is logged. Two kinds of rule: known secret values (the configured
// keys and passwords, registered once at startup with setKnownSecrets) and secret shapes (an api_key or
// mailto pair, a Bearer token, an sk-ant- key, a session cookie). Text with neither is returned unchanged.
const REDACTED = '[redacted]'

let knownSecrets: string[] = []

// Registers the configured secret values. Called once at startup with the values the config already reads.
export function setKnownSecrets(values: ReadonlyArray<string | undefined>): void {
  knownSecrets = values.filter((value): value is string => typeof value === 'string' && value.length > 0)
}

// Pattern rules. Each keeps the text before the secret (the key name, the scheme, the cookie name) and drops the value.
const SHAPES: Array<[RegExp, string]> = [
  [/((?:api_key|apiKey|mailto)["']?\s*[:=]\s*["']?)[^"'&\s,}]+/gi, `$1${REDACTED}`],
  [/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, `$1${REDACTED}`],
  [/sk-ant-[A-Za-z0-9_-]+/g, REDACTED],
  [/(wos-session=)[^;\s"]+/g, `$1${REDACTED}`],
]

/** The text with every known secret, the extra values given (for one call's key), and every secret-shaped value replaced by [redacted]. */
export function redact(text: string, extra: readonly string[] = []): string {
  let out = text
  for (const secret of [...knownSecrets, ...extra]) out = out.split(secret).join(REDACTED)
  for (const [pattern, replacement] of SHAPES) out = out.replace(pattern, replacement)
  return out
}
