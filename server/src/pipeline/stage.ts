import { generateText, type LanguageModel } from 'ai'
import type { PipelineConfig, Stage } from './config.ts'

// The only function in the pipeline that calls a model.
export type Call = (prompt: string) => Promise<{ text: string }>

export type ModelRegistry = { languageModel(id: string): LanguageModel }

export type StageSettings = { config: PipelineConfig; registry: ModelRegistry }

export async function callStage(stage: Stage, prompt: string, settings: StageSettings): Promise<{ text: string }> {
  const { model, effort } = settings.config[stage]
  const provider = model.slice(0, model.indexOf(':'))
  const result = await generateText({
    model: settings.registry.languageModel(model),
    prompt,
    // Effort is passed under the provider's own name, so each provider reads its own options.
    providerOptions: { [provider]: { effort } },
  })
  return { text: result.text }
}

// A Call for one stage, for the stage functions to take as a dependency.
export function stageCall(stage: Stage, settings: StageSettings): Call {
  return (prompt) => callStage(stage, prompt, settings)
}
