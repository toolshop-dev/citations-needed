import { describe, expect, it, vi } from 'vitest'

// The model call is mocked at the SDK boundary, so no request leaves the machine.
const generateText = vi.fn(async (_options: Record<string, unknown>) => ({ text: 'ok' }))
vi.mock('ai', async (importOriginal) => ({ ...(await importOriginal<typeof import('ai')>()), generateText }))

const { realModelCall } = await import('../evals/shared.ts')

describe('round 11: the real model call makes no SDK retry', () => {
  it('passes maxRetries 0 to the model call, so a retry is never a paid call the guard did not reserve', async () => {
    generateText.mockClear()
    const call = realModelCall('structure', { model: 'anthropic:claude-haiku-5-5', effort: 'low' })
    expect(await call('prompt')).toBe('ok')
    expect(generateText).toHaveBeenCalledTimes(1)
    expect(generateText.mock.calls[0][0]).toMatchObject({ maxRetries: 0 })
  })
})
