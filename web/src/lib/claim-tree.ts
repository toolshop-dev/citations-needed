// Turns the server's flat claim list into the claims the list draws, one level, in the order the server sent them.
import type { Claim, EvidenceType, Recency } from "@/lib/claims"
import type { ServerClaim, ServerEvidence } from "@/lib/api"

const EVIDENCE: Record<ServerEvidence, EvidenceType> = {
  statistic: "statistic",
  source: "source",
  counterargument: "counter",
  assumption: "assumption",
  logic_gap: "logic-gap",
  none: "holds",
}

export function buildClaimList(rows: ServerClaim[]): { claims: Claim[]; savedIds: string[] } {
  const claims: Claim[] = rows.map((row) => ({
    id: row.id,
    text: row.text,
    evidence: EVIDENCE[row.evidence] ?? "holds",
    note: row.note || undefined,
    recency: row.recency === "recent" || row.recency === "foundational" ? (row.recency as Recency) : undefined,
  }))
  return { claims, savedIds: rows.filter((r) => r.hasReading).map((r) => r.id) }
}

/** The first claim with this id, or undefined. */
export function findClaim(claims: Claim[], id: string): Claim | undefined {
  return claims.find((claim) => claim.id === id)
}
