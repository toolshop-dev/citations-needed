export const DEFAULT_BASE_URL = 'https://api.openalex.org'

export type OpenAlexConfig = {
  // Polite-pool contact address, sent as `mailto`. Read only from OPENALEX_MAILTO.
  mailto?: string
  // Optional API key, sent as `api_key`. Read only from OPENALEX_API_KEY.
  apiKey?: string
  baseUrl: string
}

/** Builds the config from an env-like record. Blank values count as unset. */
export function openAlexConfig(env: Record<string, string | undefined>): OpenAlexConfig {
  const present = (key: string) => env[key]?.trim() || undefined
  return {
    mailto: present('OPENALEX_MAILTO'),
    apiKey: present('OPENALEX_API_KEY'),
    baseUrl: DEFAULT_BASE_URL,
  }
}
