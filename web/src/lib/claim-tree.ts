// Turns the server's flat claim list (parent_id links) into the nested tree the claim tree draws.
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

export function buildClaimTree(rows: ServerClaim[]): { tree: Claim[]; savedIds: string[] } {
  const nodes = new Map<string, Claim>()
  for (const row of rows) {
    nodes.set(row.id, {
      id: row.id,
      text: row.text,
      evidence: EVIDENCE[row.evidence] ?? "holds",
      note: row.note || undefined,
      recency: row.recency === "recent" || row.recency === "foundational" ? (row.recency as Recency) : undefined,
      subclaims: [],
    })
  }
  const tree: Claim[] = []
  for (const row of rows) {
    const node = nodes.get(row.id)!
    const parent = row.parent_id === null ? undefined : nodes.get(row.parent_id)
    ;(parent ? parent.subclaims : tree).push(node)
  }
  return { tree, savedIds: rows.filter((r) => r.hasReading).map((r) => r.id) }
}

export function findClaim(tree: Claim[], id: string): Claim | undefined {
  for (const claim of tree) {
    if (claim.id === id) return claim
    const inside = findClaim(claim.subclaims, id)
    if (inside) return inside
  }
  return undefined
}
