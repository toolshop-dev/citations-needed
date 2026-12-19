// The judge grades a written justification against a rubric. Used by select.ts only, where two configurations disagree.
import { extractJson } from '../src/pipeline/json.ts'
import type { ModelCall } from './shared.ts'

export const JUDGE_MODEL = 'anthropic:claude-opus-5-5'
export const JUDGE_EFFORT = 'medium' as const

export const RUBRIC = `Score the justification from 1 to 5 for how well it supports the claim.
5: each item is described only from its metadata or abstract, and the reason names how it fills the stated gap.
4: accurate and useful, with one weak point.
3: plausible but vague, or does not say how the item fills the gap.
2: describes the item in a way the metadata does not support.
1: irrelevant, or invents content the candidate does not have.`

export type JudgeVerdict = { score: number; reason: string }

export function judgePrompt(claimText: string, justifications: string[]): string {
  return `${RUBRIC}

Claim: "${claimText}"

Justifications, one per selected item:
${justifications.map((j, i) => `${i + 1}. ${j}`).join('\n')}

Return only JSON, with no commentary, in this shape:
{"score":4,"reason":"one sentence"}`
}

// The judge's reply is parsed by hand: a whole number from 1 to 5 and a string reason. Anything else throws.
export function parseJudgeReply(text: string): JudgeVerdict {
  const data = extractJson(text) as { score?: unknown; reason?: unknown }
  if (typeof data.score !== 'number' || !Number.isInteger(data.score) || data.score < 1 || data.score > 5) {
    throw new Error('judge score must be a whole number from 1 to 5')
  }
  if (typeof data.reason !== 'string') throw new Error('judge reason must be a string')
  return { score: data.score, reason: data.reason }
}

// The judge's whole-number score and reason, from one configuration's justifications. The caller truncates each one first.
export async function judgeJustifications(
  claimText: string,
  justifications: string[],
  call: ModelCall,
): Promise<JudgeVerdict> {
  return parseJudgeReply(await call(judgePrompt(claimText, justifications)))
}
