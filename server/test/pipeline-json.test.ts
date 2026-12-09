import { describe, expect, it } from 'vitest'
import { extractJson } from '../src/pipeline/json.ts'

describe('extractJson', () => {
  it('returns the object between the first { and the last }, with prose removed', () => {
    const text = 'Here is the outline:\n{"claims":[{"id":"c1"}]}\nHope that helps.'
    expect(extractJson(text)).toEqual({ claims: [{ id: 'c1' }] })
  })

  it('throws when there is no opening brace', () => {
    expect(() => extractJson('no braces at all')).toThrow('the response had no JSON in it')
  })

  it('throws when the last closing brace comes before the first opening brace', () => {
    expect(() => extractJson('} then {')).toThrow('the response had no JSON in it')
  })

  it('throws a JSON parse error for malformed JSON between the braces', () => {
    expect(() => extractJson('prose {"claims": [oops]} prose')).toThrow(SyntaxError)
  })
})
