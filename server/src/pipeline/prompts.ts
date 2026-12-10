// Prompt text copied unchanged from the prototype. Do not reword without updating the fixture.
import type { Claim, Evidence, Recency } from './claims.ts'
import type { Candidate } from './find-reading.ts'

export const EVIDENCE: Record<Evidence, { label: string }> = {
  statistic: { label: 'Statistic needed' },
  source: { label: 'Source needed' },
  counterargument: { label: 'Counter-argument' },
  assumption: { label: 'Assumption' },
  logic_gap: { label: 'Logic gap' },
  none: { label: 'Holds as stated' },
}

export function recencyText(claim: { recency: Recency }): string {
  if (claim.recency === 'recent') return 'recent work from the last five years, because the claim is about current conditions'
  if (claim.recency === 'foundational') return 'classic and foundational critical work, whatever its date'
  return 'no strong preference on date'
}

export function structurePrompt(text: string): string {
  return `You are helping someone turn a rough, rambling argument into a structured outline of its claims.

Break the text into distinct claims, all at one level. Where narrower claims support a claim, put their wording in "sub_claims" on the claim they support, and list each of them as a claim of its own too. Each claim is one plain sentence, stated the way the author most plausibly means it. Use at most 25 claims. Do not invent claims the author did not make; the only exception is a counter-argument note, which goes in "note", not in the claim list.

For each claim, set "evidence" to the single most useful kind of support it still needs:
- "statistic": it rests on a quantitative claim that should be checked against data.
- "source": a secondary source making the same point would strengthen it.
- "counterargument": a serious opposing view exists. In "note", state the strongest version of that objection, fairly.
- "assumption": it relies on an unstated premise. In "note", name the premise.
- "logic_gap": the conclusion does not follow from what is given. In "note", say what is missing.
- "none": it is reasonably self-supporting as stated.

For each claim, also set "recency" to say how old the supporting reading should be:
- "recent": the claim is about current or near-future conditions, such as trends, markets, technology adoption or forecasts. Supporting work should be from the last five years.
- "foundational": the claim is conceptual, historical or theoretical, so classic critical work is the right reading whatever its date.
- "either": no strong view either way.

Return only JSON, with no commentary, in this shape:
{"claims":[{"id":"c1","text":"...","evidence":"statistic","note":"...","recency":"recent","sub_claims":["..."]}]}

Text to structure:
<<<
${text}
>>>`
}

export function searchPlanPrompt(claim: Claim, subs: string): string {
  return `A writer is building an argument and needs academic support for one claim. Write 2 or 3 short search queries for the OpenAlex scholarly index, which covers journal articles, books and book chapters.

Claim: "${claim.text}"
Kind of support needed: ${EVIDENCE[claim.evidence].label}
Note from the earlier analysis: ${claim.note || 'none'}

Rules:
- Do not reuse the claim's wording. Name the underlying concepts and the field vocabulary a scholar would search, for example "skills demand job advertisements" rather than the claim itself.
- Keep each query to 2 to 5 words. Plain keyword phrases work better than sentences.
- Sub-claims that support this claim: ${subs || 'none'}. Cover what they need, not only the outer wording.
- Time frame: ${recencyText(claim)}. For recent claims, include current terms such as named technologies, roles or markets.
- Aim for rigorous, peer-reviewed or scholarly work. If the support needed is a counter-argument, make at least one query aimed at critics of the claim.
- Do not name a specific author or work unless you are certain it exists.

Return only JSON, with no commentary, in this shape:
{"searches":[{"query":"..."}]}`
}

export function selectPrompt(claim: Claim, candidates: Candidate[]): string {
  const list = candidates.map((c) => [
    c.id,
    c.type || 'item',
    c.title,
    c.authors || 'authors unknown',
    c.year || 'year unknown',
    c.venue || 'venue unknown',
    c.citations == null ? 'citations n/a' : 'citations ' + c.citations,
    c.accessLabel,
    'abstract: ' + (c.abstract || 'not available'),
  ].join(' | ')).join('\n')

  return `A writer needs real academic support for one claim in an argument. Below are search results from the OpenAlex scholarly index. Choose the candidates that best fill the gap.

Claim: "${claim.text}"
Kind of support needed: ${EVIDENCE[claim.evidence].label}
Note from the earlier analysis: ${claim.note || 'none'}

Rules:
- Use only the candidates listed. Copy each id exactly. Do not invent any work.
- Describe each item only from the metadata and abstract shown. Do not claim you have read the full text.
- Order of preference:
  1. Items with free digital access (access label says open access).
  2. Peer-reviewed journal articles and scholarly books, especially those with more citations.
  3. Other credible academic work. Exclude blog posts and general-interest pieces.
- If the support needed is a counter-argument, include at least one candidate that argues against the claim.
- Time frame: ${recencyText(claim)}. For recent claims, drop older work unless it is the only evidence on a point, and say so in "why". For foundational claims, classic critical work is preferred even if it is old.
- Choose up to 5. If fewer than 2 are suitable, fill "fallback_searches" with up to 3 search strings the writer can try by hand. Otherwise leave it empty.

Candidates (id | type | title | authors | year | venue | citations | access | abstract):
${list}

Return only JSON, with no commentary, in this shape:
{"selected":[{"candidate_id":"k1","why":"one sentence on how it fills this gap"}],"fallback_searches":[{"query":"..."}]}`
}
