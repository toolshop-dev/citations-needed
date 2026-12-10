import { normaliseClaims, type Claim } from './claims.ts'
import { extractJson } from './json.ts'
import { structurePrompt } from './prompts.ts'
import type { Call, StageSource } from './stage.ts'

// The structure stage's claims, and where its reply came from.
export async function runStructure(text: string, deps: { call: Call }): Promise<{ claims: Claim[]; source: StageSource }> {
  const { text: reply, cached, calledAt } = await deps.call(structurePrompt(text))
  const data = extractJson(reply) as { claims?: unknown }
  return { claims: normaliseClaims(data.claims), source: { cached, calledAt } }
}
