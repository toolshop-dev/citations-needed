import { generateText, type LanguageModel } from 'ai'
import type { Database } from '../db/client.ts'
import { cacheKey, findCached, storeCached } from '../data/model-cache.ts'
import { errorFields, logger } from '../log.ts'
import { redact } from '../redact.ts'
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

// maxRetries is passed to the SDK only when set; left unset, the SDK's own default applies.
export type StageSettings = { config: PipelineConfig; registry: ModelRegistry; cache?: CacheOption; maxRetries?: number }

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
  let result: Awaited<ReturnType<typeof generateText>>
  try {
    result = await generateText({
      model: settings.registry.languageModel(model),
      prompt,
      // Effort is passed under the provider's own name, so each provider reads its own options.
      providerOptions: { [provider]: { effort } },
      ...(settings.maxRetries !== undefined ? { maxRetries: settings.maxRetries } : {}),
    })
  } catch (error) {
    logger.error('model call failed', { service: 'model', provider, model, stage, ...providerFailure(error) })
    throw error
  }
  const calledAt = new Date()
  logger.info('model call completed', { service: 'model', provider, model, stage })
  // Postgres text cannot hold a NUL byte, so one in a reply would fail the store after a good call. It is removed
  // from the reply itself, so a fresh call and a later cache hit return the same text.
  const text = result.text.replaceAll('\u0000', '')
  if (cache) await storeCached(cache.db, cache.ownerId, stage, key, text, calledAt)
  return { text, cached: false, calledAt: calledAt.toISOString() }
}

// The provider's status, error code and message from a failed call. The provider's body is redacted before
// it is cut, so a secret it repeats cannot be split at the cut and survive.
function providerFailure(error: unknown): Record<string, unknown> {
  const body = (error as { responseBody?: unknown } | null)?.responseBody
  if (typeof body !== 'string') return errorFields(error)
  let parsed: { type?: unknown; error?: { type?: unknown; message?: unknown } } = {}
  try {
    parsed = JSON.parse(body) as typeof parsed
  } catch {
    // A body that is not JSON is logged as it is, below.
  }
  const providerCode = parsed.error?.type ?? parsed.type
  const providerMessage = typeof parsed.error?.message === 'string' ? redact(parsed.error.message).slice(0, 300) : undefined
  return {
    ...errorFields(error),
    providerCode: typeof providerCode === 'string' ? providerCode : undefined,
    providerMessage,
    providerBody: redact(body).slice(0, 300),
  }
}

// A Call for one stage, for the stage functions to take as a dependency.
export function stageCall(stage: Stage, settings: StageSettings): Call {
  return (prompt) => callStage(stage, prompt, settings)
}
