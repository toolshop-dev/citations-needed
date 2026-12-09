import { createAnthropic } from '@ai-sdk/anthropic'
import { createProviderRegistry } from 'ai'

// Only anthropic is registered in this change. Adding a provider means adding it here and naming it in config.
export function createModelRegistry(options: { anthropicApiKey?: string }) {
  return createProviderRegistry({
    anthropic: createAnthropic({ apiKey: options.anthropicApiKey }),
  })
}
