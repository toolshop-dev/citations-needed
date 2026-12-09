import { eq } from 'drizzle-orm'
import type { Database } from '../db/client.ts'
import { stageSetting } from '../db/schema.ts'
import { EFFORTS, STAGES, type Effort, type PipelineConfig, type Stage, type StageConfig } from '../pipeline/config.ts'
import { OFFERED_MODELS } from '../pipeline/provider.ts'

export type StageChoice = { model: string; effort: Effort }

export function isStage(value: unknown): value is Stage {
  return typeof value === 'string' && (STAGES as readonly string[]).includes(value)
}

/** Checks a body for one stage's choice. Returns undefined when the model is not offered or the effort is not low, medium or high. */
export function parseStageChoice(body: unknown): StageChoice | undefined {
  const { model, effort } = (body ?? {}) as { model?: unknown; effort?: unknown }
  if (typeof model !== 'string' || !OFFERED_MODELS.includes(model)) return undefined
  if (typeof effort !== 'string' || !EFFORTS.includes(effort)) return undefined
  return { model, effort: effort as Effort }
}

/** Saves the owner's choice for one stage, replacing any earlier choice for that stage. */
export async function saveStageChoice(db: Database, ownerId: number, stage: Stage, choice: StageChoice): Promise<void> {
  await db
    .insert(stageSetting)
    .values({ ownerId, stage, model: choice.model, effort: choice.effort })
    .onConflictDoUpdate({
      target: [stageSetting.ownerId, stageSetting.stage],
      set: { model: choice.model, effort: choice.effort, updatedAt: new Date() },
    })
}

/**
 * The stage configuration for one owner: the choices the owner saved, and the env defaults for every stage
 * the owner has not chosen. Other owners' choices never apply.
 */
export async function stageConfigFor(db: Database, ownerId: number, defaults: PipelineConfig): Promise<PipelineConfig> {
  const saved = await db
    .select({ stage: stageSetting.stage, model: stageSetting.model, effort: stageSetting.effort })
    .from(stageSetting)
    .where(eq(stageSetting.ownerId, ownerId))
  const config = { ...defaults } as PipelineConfig
  for (const row of saved) {
    if (isStage(row.stage) && EFFORTS.includes(row.effort)) {
      config[row.stage] = { model: row.model, effort: row.effort as Effort } as StageConfig
    }
  }
  return config
}
