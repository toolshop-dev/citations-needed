import { normaliseClaims, type Claim } from './claims.ts'
import { extractJson } from './json.ts'
import { structurePrompt } from './prompts.ts'
import type { Call } from './stage.ts'

export async function runStructure(text: string, deps: { call: Call }): Promise<Claim[]> {
  const { text: reply } = await deps.call(structurePrompt(text))
  const data = extractJson(reply) as { claims?: unknown }
  return normaliseClaims(data.claims)
}
