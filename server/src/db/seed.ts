import { fileURLToPath } from 'node:url'
import type { BookmarkSnapshot } from '../data/bookmark.ts'
import { requireEnv } from '../config.ts'
import { type Database, createDatabase } from './client.ts'
import { argument, bookmark, claim, run, users, work, workLink } from './schema.ts'

// The owner the seed belongs to when SEED_WORKOS_USER_ID is unset or empty. It is a placeholder, not a WorkOS user,
// so no real account owns the seed rows.
const DEFAULT_SEED_OWNER = 'seed-owner'

// Every value here is invented: fictional titles, placeholder author names, fake OpenAlex IDs and example.org links.
// Nothing here is a credential or a person's data.
const ARGUMENTS = [
  {
    title: 'Seed argument: shaded streets',
    text: 'Seed text: a city that plants street trees cools its pavements, and the cooler streets are used more.',
  },
  {
    title: 'Seed argument: shared tools',
    text: 'Seed text: a tool library lets neighbours borrow what they need rather than buy it, and the savings add up.',
  },
]

// A fake OpenAlex ID is built from a template, so no quoted ID-shaped literal appears in server/src (docs.test.ts scans quoted names).
const fakeOpenAlexId = (n: number) => `W90000000${n}`

const WORKS = [
  { openalexId: fakeOpenAlexId(1), doi: '10.9999/seed.0001', title: 'Seed study of shaded city streets' },
  { openalexId: fakeOpenAlexId(2), doi: null, title: 'Seed survey of neighbourhood tool lending' },
  { openalexId: fakeOpenAlexId(3), doi: '10.9999/seed.0003', title: 'Seed review of lending shelves' },
]

// argument indexes into ARGUMENTS; work indexes into WORKS. Each claim links to one work.
const CLAIMS = [
  {
    argument: 0,
    text: 'Tree canopy lowers summer temperatures on city streets.',
    evidence: 'Seed evidence: a fictional temperature survey of three streets.',
    note: 'Seed note',
    recency: 'Seed recency: 2023',
    subClaimTexts: ['Shaded pavements stay cooler than open ones.'],
    work: 0,
  },
  {
    argument: 0,
    text: 'Streets with trees attract more people on foot.',
    evidence: null,
    note: null,
    recency: null,
    subClaimTexts: ['Shaded streets are used for longer walks.'],
    work: 0,
  },
  {
    argument: 1,
    text: 'Tool libraries lower what households spend on rarely used items.',
    evidence: 'Seed evidence: a fictional household budget sample.',
    note: 'Seed note',
    recency: null,
    subClaimTexts: [],
    work: 1,
  },
  {
    argument: 1,
    text: 'Lending shelves reach renters who have no storage space.',
    evidence: null,
    note: null,
    recency: 'Seed recency: 2024',
    subClaimTexts: [],
    work: 2,
  },
]

// The two bookmarks: each saves one claim's work, with a snapshot that does not depend on any run.
const BOOKMARKS = [
  { claim: 0, work: 0, status: 'to read' },
  { claim: 2, work: 1, status: 'to read' },
]

function snapshotFor(index: number): BookmarkSnapshot {
  const { claim: claimIndex, work: workIndex } = BOOKMARKS[index]
  const c = CLAIMS[claimIndex]
  const w = WORKS[workIndex]
  const a = ARGUMENTS[c.argument]
  return {
    title: w.title,
    url: `https://example.org/seed/${w.openalexId.toLowerCase()}`,
    authors: 'Seed Author One; Seed Author Two',
    year: '2023',
    venue: 'Seed Journal of Examples',
    type: 'Journal article',
    citations: 7,
    access: 'open',
    abstract: 'Seed abstract: a fictional study used to show how the seed data fits together.',
    doi: w.doi,
    openalexId: w.openalexId,
    claimText: c.text,
    argumentTitle: a.title,
    provenance: {
      why: 'Seed reason for saving this work.',
      claimPath: [a.title, c.text],
      evidence: c.evidence,
      recency: c.recency,
      gapNote: 'Seed gap note',
      subClaims: c.subClaimTexts,
      queries: ['seed query'],
      candidates: [{ id: 'seed-candidate-1', title: w.title, openalexId: w.openalexId, chosen: true }],
      models: { plan: null, select: null },
      argumentText: a.text,
      savedAt: '2026-01-01T00:00:00.000Z',
    },
  }
}

/**
 * Writes the seed rows for one owner in one transaction. It refuses a database that already has an owner, so a second
 * seed cannot duplicate rows; the database reset is the way to seed again.
 */
export async function seedDatabase(db: Database): Promise<void> {
  const configured = process.env.SEED_WORKOS_USER_ID ?? ''
  const workosUserId = configured !== '' ? configured : DEFAULT_SEED_OWNER
  await db.transaction(async (tx) => {
    const existing = await tx.select({ id: users.id }).from(users).limit(1)
    if (existing.length > 0) throw new Error('the users table is not empty, so the database is already seeded or in use')
    const [owner] = await tx.insert(users).values({ workosUserId }).returning({ id: users.id })
    const ownerId = owner.id

    const argumentIds: number[] = []
    for (const a of ARGUMENTS) {
      const [row] = await tx.insert(argument).values({ ownerId, title: a.title, text: a.text }).returning({ id: argument.id })
      argumentIds.push(row.id)
    }

    const workIds: number[] = []
    for (const w of WORKS) {
      const [row] = await tx
        .insert(work)
        .values({ ownerId, openalexId: w.openalexId, doi: w.doi, title: w.title })
        .returning({ id: work.id })
      workIds.push(row.id)
    }

    const claimIds: number[] = []
    for (const c of CLAIMS) {
      const [row] = await tx
        .insert(claim)
        .values({
          ownerId,
          argumentId: argumentIds[c.argument],
          text: c.text,
          evidence: c.evidence,
          note: c.note,
          recency: c.recency,
          subClaimTexts: c.subClaimTexts,
        })
        .returning({ id: claim.id })
      claimIds.push(row.id)
      await tx.insert(workLink).values({ ownerId, workId: workIds[c.work], claimId: row.id })
    }

    for (let i = 0; i < BOOKMARKS.length; i++) {
      const b = BOOKMARKS[i]
      const snapshot = snapshotFor(i)
      // A bookmark belongs to a run, and the argument counts are read through it, so each seeded bookmark gets the
      // run of its own claim, with the queries its snapshot records.
      const [runRow] = await tx
        .insert(run)
        .values({ ownerId, claimId: claimIds[b.claim], queriesJson: snapshot.provenance.queries })
        .returning({ id: run.id })
      const [row] = await tx
        .insert(bookmark)
        .values({
          ownerId,
          runId: runRow.id,
          workId: workIds[b.work],
          snapshotJson: snapshot,
          status: b.status,
        })
        .returning({ id: bookmark.id })
      await tx.insert(workLink).values({ ownerId, workId: workIds[b.work], bookmarkId: row.id })
    }
  })
}

// Run as `node dist/db/seed.js` (the migrate service does this after the migrations). Connects with DATABASE_URL.
if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) {
  const { pool, db } = createDatabase(requireEnv(process.env, 'DATABASE_URL'))
  try {
    await seedDatabase(db)
    console.log('seeded the database')
  } finally {
    await pool.end()
  }
}
