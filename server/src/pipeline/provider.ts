import { createAnthropic } from '@ai-sdk/anthropic'
import { createProviderRegistry } from 'ai'

// The models a user can choose for a stage. Each is a provider-prefixed id the registry resolves.
export const OFFERED_MODELS: readonly string[] = [
  'anthropic:claude-haiku-5-5',
  'anthropic:claude-sonnet-5-5',
  'anthropic:claude-opus-5-5',
]

// Only anthropic is registered in this change. Adding a provider means adding it here and naming it in config.
export function createModelRegistry(options: { anthropicApiKey?: string }) {
  return createProviderRegistry({
    anthropic: createAnthropic({ apiKey: options.anthropicApiKey }),
  })
}
