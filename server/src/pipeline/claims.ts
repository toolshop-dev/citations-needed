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

  // Empty claims are dropped before the cap, so they do not use up the 25 places.
  const list: Claim[] = raw.flatMap((item, i): Claim[] => {
    const c = (item ?? {}) as Record<string, unknown>
    // Only a string is a claim text. Other values are dropped, not converted.
    const text = typeof c.text === 'string' ? c.text.trim() : ''
    if (!text) return []
    return [{
      id: String(c.id || `c${i + 1}`),
      text,
      evidence: Object.hasOwn(EVIDENCE, String(c.evidence)) ? (c.evidence as Evidence) : 'none',
      note: c.note ? String(c.note) : '',
      recency: c.recency === 'recent' || c.recency === 'foundational' ? c.recency : 'either',
      sub_claims: subClaimsFrom(c.sub_claims),
    }]
  }).slice(0, MAX_CLAIMS)

  // A duplicate takes the first `<id>_<n>` that no claim in the list already has, so the first occurrence keeps its id.
  const taken = new Set(list.map((c) => c.id))
  const seen = new Set<string>()
  list.forEach((c, i) => {
    if (seen.has(c.id)) {
      let n = i
      while (taken.has(`${c.id}_${n}`)) n++
      c.id = `${c.id}_${n}`
      taken.add(c.id)
    }
    seen.add(c.id)
  })

  return list
}

// Sub-claim texts the model sent: strings only, trimmed, non-empty and de-duplicated (first occurrence kept), at most 8.
// Other values are dropped, not converted to text.
export function subClaimsFrom(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const texts = raw.flatMap((s) => (typeof s === 'string' && s.trim() ? [s.trim()] : []))
  return [...new Set(texts)].slice(0, MAX_SUB_CLAIMS)
}
