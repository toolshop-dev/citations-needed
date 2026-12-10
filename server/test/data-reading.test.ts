import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { latestReadingForClaim, storeReading } from '../src/data/candidate.ts'
import { createArgument } from '../src/data/argument.ts'
import { createClaim } from '../src/data/claim.ts'
import { NotFoundError } from '../src/data/errors.ts'
import { run, runCandidate, users, work } from '../src/db/schema.ts'
import type { Candidate, Reading } from '../src/pipeline/find-reading.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

let ctx: TestDb

beforeEach(async () => {
  ctx = await createTestDb()
})

afterEach(async () => {
  await ctx.client.close()
})

async function addUser(username: string): Promise<number> {
  const [row] = await ctx.db.insert(users).values({ workosUserId: 'wos_' + username }).returning({ id: users.id })
  return row.id
}

function candidate(id: string, openalexId: string, doi: string): Candidate {
  return {
    id,
    type: '',
    title: `Title ${id}`,
    authors: 'A. Author',
    year: '2020',
    venue: 'Venue',
    citations: 3,
    abstract: 'Abstract',
    url: doi ? `https://doi.org/${doi}` : `https://openalex.org/${openalexId}`,
    doi,
    accessLabel: 'open access',
    openalexId,
  }
}

const models = {
  planModel: 'anthropic:claude-haiku-5-5',
  planEffort: 'low',
  selectModel: 'anthropic:claude-sonnet-5-5',
  selectEffort: 'medium',
}

describe('storeReading', () => {
  it('stores the run, every candidate as a work and a run_candidate, and the selection with its reason', async () => {
    const alice = await addUser('alice')
    const arg = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')
    const claimId = await createClaim(ctx.db, alice, arg, 'Coffee improves focus.')

    const k1 = candidate('k1', 'W1', '10.1/one')
    const k2 = candidate('k2', 'W2', '10.1/two')
    const reading: Reading = {
      queries: ['coffee focus'],
      candidates: [k1, k2],
      selected: [{ item: k2, why: 'directly on point' }],
      fallbackSearches: ['caffeine attention'],
    }

    const runId = await storeReading(ctx.db, alice, claimId, reading, models)

    const [stored] = await ctx.db.select().from(run).where(eq(run.id, runId))
    expect(stored).toMatchObject({
      ownerId: alice,
      claimId,
      planModel: models.planModel,
      selectEffort: 'medium',
      queriesJson: ['coffee focus'],
      fallbackJson: ['caffeine attention'],
    })

    const rows = await ctx.db.select().from(runCandidate).where(eq(runCandidate.runId, runId))
    const byKey = new Map(rows.map((r) => [r.candidateKey, r]))
    expect([...byKey.keys()].sort()).toEqual(['k1', 'k2'])
    expect(byKey.get('k1')).toMatchObject({ selected: false, reason: null, snapshotJson: k1 })
    expect(byKey.get('k2')).toMatchObject({ selected: true, reason: 'directly on point', snapshotJson: k2 })

    const works = await ctx.db.select({ openalexId: work.openalexId, doi: work.doi }).from(work)
    expect(works.map((w) => w.openalexId).sort()).toEqual(['W1', 'W2'])
  })

  it('a work returned for two claims is stored once, with one work_link per claim', async () => {
    const alice = await addUser('alice')
    const arg = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')
    const claimA = await createClaim(ctx.db, alice, arg, 'Coffee improves focus.')
    const claimB = await createClaim(ctx.db, alice, arg, 'Caffeine aids attention.')
    const reading: Reading = { queries: ['q'], candidates: [candidate('k1', 'W1', '10.1/shared')], selected: [], fallbackSearches: [] }

    await storeReading(ctx.db, alice, claimA, reading, models)
    await storeReading(ctx.db, alice, claimB, reading, models)

    const works = await ctx.db.select({ id: work.id }).from(work).where(eq(work.ownerId, alice))
    expect(works).toHaveLength(1)
    const links = await ctx.client.query<{ claim_id: number; work_id: number }>(
      'select claim_id, work_id from work_link where owner_id = $1 order by claim_id',
      [alice],
    )
    expect(links.rows).toEqual([
      { claim_id: claimA, work_id: works[0].id },
      { claim_id: claimB, work_id: works[0].id },
    ])
  })

  it('re-running find reading for a claim adds no work and no second link to the same work', async () => {
    const alice = await addUser('alice')
    const arg = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')
    const claimId = await createClaim(ctx.db, alice, arg, 'Coffee improves focus.')
    const reading: Reading = { queries: ['q'], candidates: [candidate('k1', 'W1', '10.1/again')], selected: [], fallbackSearches: [] }

    await storeReading(ctx.db, alice, claimId, reading, models)
    await storeReading(ctx.db, alice, claimId, reading, models)

    expect(await ctx.db.select({ id: work.id }).from(work)).toHaveLength(1)
    const links = await ctx.client.query('select id from work_link where owner_id = $1 and claim_id = $2', [alice, claimId])
    expect(links.rows).toHaveLength(1)
  })

  it('stores a DOI once per run: a second record with the same DOI is the same work', async () => {
    const alice = await addUser('alice')
    const arg = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')
    const claimId = await createClaim(ctx.db, alice, arg, 'Coffee improves focus.')

    const reading: Reading = {
      queries: ['q'],
      candidates: [candidate('k1', 'W1', '10.1/same'), candidate('k2', 'W2', '10.1/same'), candidate('k3', 'W3', '')],
      selected: [],
      fallbackSearches: [],
    }
    const runId = await storeReading(ctx.db, alice, claimId, reading, models)

    const works = await ctx.db.select({ openalexId: work.openalexId, doi: work.doi }).from(work)
    expect(works).toEqual([
      { openalexId: 'W1', doi: '10.1/same' },
      { openalexId: 'W3', doi: null },
    ])
    const rows = await ctx.db.select({ key: runCandidate.candidateKey, workId: runCandidate.workId }).from(runCandidate).where(eq(runCandidate.runId, runId))
    const [w1] = await ctx.db.select({ id: work.id }).from(work).where(eq(work.openalexId, 'W1'))
    expect(rows.find((r) => r.key === 'k2')?.workId).toBe(w1.id)
  })

  it('refuses a claim the owner does not hold, and writes no run', async () => {
    const alice = await addUser('alice')
    const bob = await addUser('bob')
    const arg = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')
    const claimId = await createClaim(ctx.db, alice, arg, 'Coffee improves focus.')
    const reading: Reading = { queries: ['q'], candidates: [candidate('k1', 'W1', '')], selected: [], fallbackSearches: [] }

    await expect(storeReading(ctx.db, bob, claimId, reading, models)).rejects.toBeInstanceOf(NotFoundError)
    expect(await ctx.db.select({ id: run.id }).from(run)).toEqual([])
    expect(await ctx.db.select({ id: work.id }).from(work)).toEqual([])
  })

  it('a record repeated in one run, and a different record with its DOI, are one work', async () => {
    const alice = await addUser('alice')
    const arg = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')
    const claimId = await createClaim(ctx.db, alice, arg, 'Coffee improves focus.')
    const reading: Reading = {
      queries: ['q'],
      candidates: [candidate('k1', 'W1', '10.1/rep'), candidate('k2', 'W1', '10.1/rep'), candidate('k3', 'W2', '10.1/rep')],
      selected: [],
      fallbackSearches: [],
    }

    await storeReading(ctx.db, alice, claimId, reading, models)

    const works = await ctx.db.select({ openalexId: work.openalexId, doi: work.doi }).from(work)
    expect(works).toEqual([{ openalexId: 'W1', doi: '10.1/rep' }])
  })

  it('a later record with a DOI already held by another work of this owner is that same work', async () => {
    const alice = await addUser('alice')
    const arg = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')
    const claimId = await createClaim(ctx.db, alice, arg, 'Coffee improves focus.')
    const first: Reading = { queries: ['q'], candidates: [candidate('k1', 'W1', '10.1/held')], selected: [], fallbackSearches: [] }
    const second: Reading = { queries: ['q2'], candidates: [candidate('k1', 'W2', '10.1/held')], selected: [], fallbackSearches: [] }

    await storeReading(ctx.db, alice, claimId, first, models)
    await expect(storeReading(ctx.db, alice, claimId, second, models)).resolves.toEqual(expect.any(Number))

    const works = await ctx.db.select({ openalexId: work.openalexId, doi: work.doi }).from(work)
    expect(works).toEqual([{ openalexId: 'W1', doi: '10.1/held' }])
  })

  it('a failure part-way through the candidates rolls back the whole reading', async () => {
    const alice = await addUser('alice')
    const arg = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')
    const claimId = await createClaim(ctx.db, alice, arg, 'Coffee improves focus.')
    const broken = { ...candidate('k2', 'W2', ''), title: null as unknown as string }
    const reading: Reading = { queries: ['q'], candidates: [candidate('k1', 'W1', ''), broken], selected: [], fallbackSearches: [] }

    await expect(storeReading(ctx.db, alice, claimId, reading, models)).rejects.toThrow()
    expect(await ctx.db.select({ id: run.id }).from(run)).toEqual([])
    expect(await ctx.db.select({ id: work.id }).from(work)).toEqual([])
  })
})

describe('latestReadingForClaim stage sources (N-2)', () => {
  const validStages = {
    plan: { cached: true, calledAt: '2026-01-01T00:00:00.000Z' },
    select: { cached: false, calledAt: '2026-01-02T00:00:00.000Z' },
  }

  async function storedRun(stages: unknown) {
    const alice = await addUser('alice')
    const arg = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')
    const claimId = await createClaim(ctx.db, alice, arg, 'Coffee improves focus.')
    const runId = await storeReading(ctx.db, alice, claimId, {
      queries: ['coffee focus'],
      candidates: [candidate('k1', 'W1', '10.1/one')],
      selected: [],
      fallbackSearches: [],
    }, models)
    await ctx.db.update(run).set({ stageSourcesJson: stages }).where(eq(run.id, runId))
    return { alice, claimId }
  }

  it('returns the stages when the stored shape is valid', async () => {
    const { alice, claimId } = await storedRun(validStages)
    expect((await latestReadingForClaim(ctx.db, alice, claimId))?.stages).toEqual(validStages)
  })

  it.each([
    ['plan.cached is not a boolean', { plan: { cached: 'yes', calledAt: '2026-01-01T00:00:00.000Z' }, select: null }],
    ['plan has no calledAt', { plan: { cached: true }, select: null }],
    ['select is a string', { plan: { cached: false, calledAt: '2026-01-01T00:00:00.000Z' }, select: 'nope' }],
    ['plan is missing', { select: null }],
    ['the value is an array', [1, 2]],
  ])('returns null stages when %s', async (_label, bad) => {
    const { alice, claimId } = await storedRun(bad)
    expect((await latestReadingForClaim(ctx.db, alice, claimId))?.stages).toBeNull()
  })
})
