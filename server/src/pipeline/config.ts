// Stage model and effort. A model is "provider:model", resolved through the provider registry.
export type Stage = 'structure' | 'plan' | 'select'
export type Effort = 'low' | 'medium' | 'high'
export type StageConfig = { model: string; effort: Effort }
export type PipelineConfig = Record<Stage, StageConfig>

type Env = Record<string, string | undefined>

export const EFFORTS: readonly string[] = ['low', 'medium', 'high']
export const STAGES: readonly Stage[] = ['structure', 'plan', 'select']

export const DEFAULTS: PipelineConfig = {
  structure: { model: 'anthropic:claude-haiku-5-5', effort: 'low' },
  plan: { model: 'anthropic:claude-haiku-5-5', effort: 'low' },
  select: { model: 'anthropic:claude-sonnet-5-5', effort: 'medium' },
}

export function loadPipelineConfig(env: Env = process.env): PipelineConfig {
  return {
    structure: readStage(env, 'PIPELINE_STRUCTURE_MODEL', 'PIPELINE_STRUCTURE_EFFORT', DEFAULTS.structure),
    plan: readStage(env, 'PIPELINE_PLAN_MODEL', 'PIPELINE_PLAN_EFFORT', DEFAULTS.plan),
    select: readStage(env, 'PIPELINE_SELECT_MODEL', 'PIPELINE_SELECT_EFFORT', DEFAULTS.select),
  }
}

// Errors name the variable only, never its value.
function readStage(env: Env, modelName: string, effortName: string, defaults: StageConfig): StageConfig {
  const model = env[modelName] || defaults.model
  const effort = env[effortName] || defaults.effort

  const colon = model.indexOf(':')
  if (colon <= 0 || colon === model.length - 1) {
    throw new Error(`${modelName} must be provider:model, for example anthropic:claude-haiku-5-5`)
  }
  if (!EFFORTS.includes(effort)) {
    throw new Error(`${effortName} must be low, medium or high`)
  }
  return { model, effort: effort as Effort }
}
