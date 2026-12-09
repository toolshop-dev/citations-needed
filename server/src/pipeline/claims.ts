// Port of the prototype's normalise(): clean up the model's outline before anything uses it.
import { EVIDENCE } from './prompts.ts'

export type Evidence = 'statistic' | 'source' | 'counterargument' | 'assumption' | 'logic_gap' | 'none'
export type Recency = 'recent' | 'foundational' | 'either'

export type Claim = {
  id: string
  parent_id: string | null
  text: string
  evidence: Evidence
  note: string
  recency: Recency
}

const MAX_CLAIMS = 25

export function normaliseClaims(raw: unknown): Claim[] {
  if (!Array.isArray(raw)) throw new Error('the outline came back in an unexpected shape')

  const list: Claim[] = raw.slice(0, MAX_CLAIMS).flatMap((item, i) => {
    const c = (item ?? {}) as Record<string, unknown>
    const text = String(c.text ?? '').trim()
    if (!text) return []
    return [{
      id: String(c.id || `c${i + 1}`),
      parent_id: c.parent_id ? String(c.parent_id) : null,
      text,
      evidence: Object.hasOwn(EVIDENCE, String(c.evidence)) ? (c.evidence as Evidence) : 'none',
      note: c.note ? String(c.note) : '',
      recency: c.recency === 'recent' || c.recency === 'foundational' ? c.recency : 'either',
    }]
  })

  // Rename duplicate ids, so the first occurrence keeps its id.
  const seen = new Set<string>()
  list.forEach((c, i) => {
    if (seen.has(c.id)) c.id = `${c.id}_${i}`
    seen.add(c.id)
  })

  breakParentCycles(list)
  return list
}

// Drop parents that match no claim, then break any cycle so every claim reaches the top level.
function breakParentCycles(list: Claim[]): void {
  const byId = new Map(list.map((c) => [c.id, c]))
  for (const c of list) {
    if (c.parent_id && !byId.has(c.parent_id)) c.parent_id = null
  }

  const done = new Set<string>()
  for (const start of list) {
    const path: Claim[] = []
    let current: Claim | undefined = start
    while (current && !done.has(current.id) && !path.includes(current)) {
      path.push(current)
      current = current.parent_id ? byId.get(current.parent_id) : undefined
    }
    // Reaching a claim already on this path means a cycle. Cut the link at the claim we re-entered.
    if (current && path.includes(current)) current.parent_id = null
    for (const c of path) done.add(c.id)
  }
}
