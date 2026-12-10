// Removes secrets from text before it is logged. Two kinds of rule: known secret values (the configured
// keys and passwords, registered once at startup with setKnownSecrets) and secret shapes (an api_key or
// mailto pair, a Bearer token, an sk-ant- key, a session cookie). Text with neither is returned unchanged.
const REDACTED = '[redacted]'

let knownSecrets: string[] = []

// Registers the configured secret values. Called once at startup with the values the config already reads.
export function setKnownSecrets(values: ReadonlyArray<string | undefined>): void {
  knownSecrets = present(values)
}

// The configured values that must never be logged: the WorkOS key and cookie password, the Anthropic key, and the
// OpenAlex key and mailto. The mailto is registered as a value because a service can echo it in prose, where the
// mailto=/mailto: pattern does not match. An unset value is left out.
export function configuredSecrets(
  config: { workos: { apiKey: string; cookiePassword: string }; anthropicApiKey?: string },
  openAlex: { apiKey?: string; mailto?: string },
): string[] {
  return present([config.workos.apiKey, config.workos.cookiePassword, config.anthropicApiKey, openAlex.apiKey, openAlex.mailto])
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function present(values: ReadonlyArray<string | undefined>): string[] {
  return values.filter((value): value is string => typeof value === 'string' && value.length > 0)
}

// Pattern rules. Each keeps the text before the secret (the key name, the scheme, the cookie name) and drops the value.
const SHAPES: Array<[RegExp, string]> = [
  [/((?:api_key|apiKey|mailto)["']?\s*[:=]\s*["']?)[^"'&\s,}]+/gi, `$1${REDACTED}`],
  [/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, `$1${REDACTED}`],
  [/sk-ant-[A-Za-z0-9_-]+/gi, REDACTED],
  [/(wos-session=)[^;\s"]+/g, `$1${REDACTED}`],
]

/** The text with every known secret, the extra values given (for one call's key), and every secret-shaped value replaced by [redacted]. */
export function redact(text: string, extra: readonly string[] = []): string {
  let out = text
  // Case-insensitive: a service may echo a key in another case, and a key is not less secret for it.
  for (const secret of [...knownSecrets, ...extra]) out = out.replace(new RegExp(escapeRegExp(secret), 'gi'), REDACTED)
  for (const [pattern, replacement] of SHAPES) out = out.replace(pattern, replacement)
  return out
}
