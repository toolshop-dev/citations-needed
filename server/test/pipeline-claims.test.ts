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

  it('sets parent_id to null when it matches no claim', () => {
    const [claim] = normaliseClaims([{ id: 'c1', text: 'x', parent_id: 'nope' }])
    expect(claim.parent_id).toBeNull()
  })

  it('breaks a two-claim cycle so both reach the top level', () => {
    const claims = normaliseClaims([
      { id: 'a', text: 'one', parent_id: 'b' },
      { id: 'b', text: 'two', parent_id: 'a' },
    ])
    expect(reachesTop(claims, 'a')).toBe(true)
    expect(reachesTop(claims, 'b')).toBe(true)
  })

  it('breaks a self-parent so the claim reaches the top level', () => {
    const claims = normaliseClaims([{ id: 'a', text: 'one', parent_id: 'a' }])
    expect(claims[0].parent_id).toBeNull()
  })

  it('reaches the top level for a claim that leads into a cycle', () => {
    const claims = normaliseClaims([
      { id: 'x', text: 'lead in', parent_id: 'a' },
      { id: 'a', text: 'one', parent_id: 'b' },
      { id: 'b', text: 'two', parent_id: 'a' },
    ])
    for (const id of ['x', 'a', 'b']) expect(reachesTop(claims, id)).toBe(true)
  })
})

function reachesTop(claims: { id: string; parent_id: string | null }[], start: string): boolean {
  const byId = new Map(claims.map((c) => [c.id, c]))
  const seen = new Set<string>()
  let current = byId.get(start)
  while (current) {
    if (seen.has(current.id)) return false
    seen.add(current.id)
    if (current.parent_id === null) return true
    current = byId.get(current.parent_id)
  }
  return false
}
