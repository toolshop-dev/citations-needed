import { generateText, type LanguageModel } from 'ai'
import type { Database } from '../db/client.ts'
import { cacheKey, findCached, storeCached } from '../data/model-cache.ts'
import type { PipelineConfig, Stage } from './config.ts'

// Where a stage's reply came from. calledAt is when the model was called: for a cache hit, the time of the original call.
export type StageSource = { cached: boolean; calledAt: string }

// Checks a value is a stage source: a boolean cached flag and the time string of the call. Stored JSON is checked with it before it leaves the server.
export function isStageSource(value: unknown): value is StageSource {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const source = value as Record<string, unknown>
  return typeof source.cached === 'boolean' && typeof source.calledAt === 'string'
}

// The only function in the pipeline that calls a model. Its reply is the text and where it came from.
export type CallResult = StageSource & { text: string }
export type Call = (prompt: string) => Promise<CallResult>

export type ModelRegistry = { languageModel(id: string): LanguageModel }

// The model cache for one owner's calls. bypass skips the lookup and replaces the stored reply with the new one.
export type CacheOption = { db: Database; ownerId: number; bypass: boolean }

export type StageSettings = { config: PipelineConfig; registry: ModelRegistry; cache?: CacheOption }

/**
 * Calls the model for one stage. With a cache option, a stored reply for the same model, effort and full prompt
 * is returned as it was stored and no model call is made; otherwise the model is called and its reply stored.
 * Without a cache option every call is fresh.
 */
export async function callStage(stage: Stage, prompt: string, settings: StageSettings): Promise<CallResult> {
  const { model, effort } = settings.config[stage]
  const cache = settings.cache
  const key = cacheKey(model, effort, prompt)
  if (cache && !cache.bypass) {
    const hit = await findCached(cache.db, cache.ownerId, key)
    if (hit) return { text: hit.response, cached: true, calledAt: hit.createdAt.toISOString() }
  }

  const provider = model.slice(0, model.indexOf(':'))
  const result = await generateText({
    model: settings.registry.languageModel(model),
    prompt,
    // Effort is passed under the provider's own name, so each provider reads its own options.
    providerOptions: { [provider]: { effort } },
  })
  const calledAt = new Date()
  // Postgres text cannot hold a NUL byte, so one in a reply would fail the store after a good call. It is removed
  // from the reply itself, so a fresh call and a later cache hit return the same text.
  const text = result.text.replaceAll('\u0000', '')
  if (cache) await storeCached(cache.db, cache.ownerId, stage, key, text, calledAt)
  return { text, cached: false, calledAt: calledAt.toISOString() }
}

// A Call for one stage, for the stage functions to take as a dependency.
export function stageCall(stage: Stage, settings: StageSettings): Call {
  return (prompt) => callStage(stage, prompt, settings)
}
