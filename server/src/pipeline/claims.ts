// Port of the prototype's normalise(): clean up the model's outline before anything uses it.
import { EVIDENCE } from './prompts.ts'

export type Evidence = 'statistic' | 'source' | 'counterargument' | 'assumption' | 'logic_gap' | 'none'
export type Recency = 'recent' | 'foundational' | 'either'

export type Claim = {
  id: string
  text: string
  evidence: Evidence
  note: string
  recency: Recency
  // The wording of the claims this one supports. Each is also listed as a claim of its own.
  sub_claims: string[]
}

const MAX_CLAIMS = 25
const MAX_SUB_CLAIMS = 8

export function normaliseClaims(raw: unknown): Claim[] {
  if (!Array.isArray(raw)) throw new Error('the outline came back in an unexpected shape')

  const list: Claim[] = raw.slice(0, MAX_CLAIMS).flatMap((item, i) => {
    const c = (item ?? {}) as Record<string, unknown>
    const text = String(c.text ?? '').trim()
    if (!text) return []
    return [{
      id: String(c.id || `c${i + 1}`),
      text,
      evidence: Object.hasOwn(EVIDENCE, String(c.evidence)) ? (c.evidence as Evidence) : 'none',
      note: c.note ? String(c.note) : '',
      recency: c.recency === 'recent' || c.recency === 'foundational' ? c.recency : 'either',
      sub_claims: subClaimsFrom(c.sub_claims),
    }]
  })

  // Rename duplicate ids, so the first occurrence keeps its id.
  const seen = new Set<string>()
  list.forEach((c, i) => {
    if (seen.has(c.id)) c.id = `${c.id}_${i}`
    seen.add(c.id)
  })

  return list
}

// Trimmed, non-empty sub-claim texts, at most 8. Anything else the model sent is ignored.
function subClaimsFrom(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((s) => String(s ?? '').trim())
    .filter(Boolean)
    .slice(0, MAX_SUB_CLAIMS)
}
