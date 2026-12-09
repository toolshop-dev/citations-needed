import { describe, expect, it } from 'vitest'
import { loadPipelineConfig } from '../src/pipeline/config.ts'

describe('loadPipelineConfig', () => {
  it('returns the prototype defaults when no variable is set', () => {
    expect(loadPipelineConfig({})).toEqual({
      structure: { model: 'anthropic:claude-haiku-5-5', effort: 'low' },
      plan: { model: 'anthropic:claude-haiku-5-5', effort: 'low' },
      select: { model: 'anthropic:claude-sonnet-5-5', effort: 'medium' },
    })
  })

  it('reads the six PIPELINE_* variables when they are set', () => {
    const config = loadPipelineConfig({
      PIPELINE_STRUCTURE_MODEL: 'anthropic:claude-opus-5-5',
      PIPELINE_STRUCTURE_EFFORT: 'high',
      PIPELINE_PLAN_MODEL: 'anthropic:claude-sonnet-5-5',
      PIPELINE_PLAN_EFFORT: 'medium',
      PIPELINE_SELECT_MODEL: 'anthropic:claude-haiku-5-5',
      PIPELINE_SELECT_EFFORT: 'high',
    })
    expect(config).toEqual({
      structure: { model: 'anthropic:claude-opus-5-5', effort: 'high' },
      plan: { model: 'anthropic:claude-sonnet-5-5', effort: 'medium' },
      select: { model: 'anthropic:claude-haiku-5-5', effort: 'high' },
    })
  })

  it('rejects an effort outside low, medium or high, and names the variable', () => {
    expect(() => loadPipelineConfig({ PIPELINE_PLAN_EFFORT: 'max' })).toThrow('PIPELINE_PLAN_EFFORT')
  })

  it('rejects a model string without a provider prefix, and names the variable without its value', () => {
    let message = ''
    try {
      loadPipelineConfig({ PIPELINE_SELECT_MODEL: 'claude-sonnet-5-5' })
    } catch (error) {
      message = String(error)
    }
    expect(message).toContain('PIPELINE_SELECT_MODEL')
    expect(message).not.toContain('claude-sonnet-5-5')
  })

  it('rejects a model string with an empty model name', () => {
    expect(() => loadPipelineConfig({ PIPELINE_STRUCTURE_MODEL: 'anthropic:' })).toThrow('PIPELINE_STRUCTURE_MODEL')
  })
})
