import { describe, expect, it } from 'vitest'
import { normaliseClaims } from '../src/pipeline/claims.ts'

describe('normaliseClaims', () => {
  it('throws when the outline is not an array', () => {
    expect(() => normaliseClaims({ claims: [] })).toThrow('the outline came back in an unexpected shape')
  })

  it('keeps at most 25 claims', () => {
    const raw = Array.from({ length: 26 }, (_, i) => ({ id: `c${i + 1}`, text: `claim ${i + 1}` }))
    const claims = normaliseClaims(raw)
    expect(claims).toHaveLength(25)
    expect(claims.at(-1)?.text).toBe('claim 25')
  })

  it('turns an unknown evidence into none, and a recency outside recent or foundational into either', () => {
    const [claim] = normaliseClaims([{ id: 'c1', text: 'x', evidence: 'vibes', recency: 'yesterday' }])
    expect(claim.evidence).toBe('none')
    expect(claim.recency).toBe('either')
  })

  it('keeps a known evidence and recency', () => {
    const [claim] = normaliseClaims([{ id: 'c1', text: 'x', evidence: 'logic_gap', recency: 'recent' }])
    expect(claim.evidence).toBe('logic_gap')
    expect(claim.recency).toBe('recent')
  })

  it('drops a claim whose text is empty after trimming', () => {
    const claims = normaliseClaims([
      { id: 'c1', text: '   ' },
      { id: 'c2', text: '  kept  ' },
    ])
    expect(claims.map((c) => c.id)).toEqual(['c2'])
    expect(claims[0].text).toBe('kept')
  })

  it('gives a missing id the name c<position>, counting from 1', () => {
    const claims = normaliseClaims([{ text: 'first' }, { id: '', text: 'second' }])
    expect(claims.map((c) => c.id)).toEqual(['c1', 'c2'])
  })

  it('renames a duplicate id to <id>_<index>, and the first occurrence keeps its id', () => {
    const claims = normaliseClaims([
      { id: 'a', text: 'one' },
      { id: 'b', text: 'two' },
      { id: 'a', text: 'three' },
      { id: 'a', text: 'four' },
    ])
    expect(claims.map((c) => c.id)).toEqual(['a', 'b', 'a_2', 'a_3'])
  })

  it('returns claims with no parent_id, each claim once, in the order the model gave them', () => {
    const claims = normaliseClaims([
      { id: 'a', text: 'one', sub_claims: ['two'] },
      { id: 'b', text: 'two', parent_id: 'a' },
    ])
    expect(claims.map((c) => c.id)).toEqual(['a', 'b'])
    for (const c of claims) expect(c, 'a claim carries no parent_id').not.toHaveProperty('parent_id')
  })

  it('keeps sub_claims trimmed and non-empty, at most 8, and an empty list when none are given', () => {
    const subs = ['  s1 ', '', 's2', '   ', ...Array.from({ length: 9 }, (_, i) => `s${i + 3}`)]
    const [withSubs, bare] = normaliseClaims([
      { id: 'a', text: 'one', sub_claims: subs },
      { id: 'b', text: 'two' },
    ])
    expect(withSubs.sub_claims).toEqual(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'])
    expect(bare.sub_claims).toEqual([])
  })
  it('keeps only string sub-claims, trimmed, non-empty and de-duplicated, never coercing other values', () => {
    const [claim] = normaliseClaims([{ id: 'a', text: 'one', sub_claims: [{ text: 'Y' }, 7, 'Z', ' Z ', 'Z'] }])
    expect(claim.sub_claims).toEqual(['Z'])
  })

  it('gives a renamed duplicate an id no other claim uses', () => {
    const claims = normaliseClaims([
      { id: 'a_2', text: 'one' },
      { id: 'a', text: 'two' },
      { id: 'a', text: 'three' },
    ])
    expect(new Set(claims.map((c) => c.id)).size).toBe(3)
    expect(claims.map((c) => c.id)[0]).toBe('a_2')
  })

  it('drops empty claims before the 25 cap, so a claim after 25 empty ones is kept', () => {
    const raw = [...Array.from({ length: 25 }, () => ({ id: 'e', text: '   ' })), { id: 'z', text: 'late' }]
    expect(normaliseClaims(raw).map((c) => c.text)).toEqual(['late'])
  })

  it('drops a claim whose text is not a string, rather than converting it', () => {
    const claims = normaliseClaims([{ id: 'a', text: ['p', 'q'] }, { id: 'b', text: 'kept' }])
    expect(claims.map((c) => c.id)).toEqual(['b'])
  })
})
