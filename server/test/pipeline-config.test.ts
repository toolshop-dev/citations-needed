import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULTS, loadPipelineConfig } from '../src/pipeline/config.ts'

const repoRoot = path.resolve(import.meta.dirname, '../..')

describe('loadPipelineConfig', () => {
  it('returns the prototype defaults when no variable is set', () => {
    expect(loadPipelineConfig({})).toEqual({
      structure: { model: 'anthropic:claude-haiku-5-5', effort: 'low' },
      plan: { model: 'anthropic:claude-haiku-5-5', effort: 'low' },
      select: { model: 'anthropic:claude-haiku-5-5', effort: 'medium' },
    })
  })

  it('returns Sonnet 5.5 for select when PIPELINE_SELECT_MODEL is set to it, keeping the effort default', () => {
    expect(loadPipelineConfig({ PIPELINE_SELECT_MODEL: 'anthropic:claude-sonnet-5-5' }).select).toEqual({
      model: 'anthropic:claude-sonnet-5-5',
      effort: 'medium',
    })
  })

  it('.env.example sets PIPELINE_SELECT_MODEL and PIPELINE_SELECT_EFFORT to the select defaults', () => {
    const example = readFileSync(path.join(repoRoot, '.env.example'), 'utf8')
    const value = (name: string) => example.match(new RegExp(`^${name}=(.*)$`, 'm'))?.[1]
    expect(value('PIPELINE_SELECT_MODEL')).toBe(DEFAULTS.select.model)
    expect(value('PIPELINE_SELECT_EFFORT')).toBe(DEFAULTS.select.effort)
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
