import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { users } from '../src/db/schema.ts'
import { createArgument } from '../src/data/argument.ts'
import { createBookmark, createBookmarkForCandidate, getBookmark } from '../src/data/bookmark.ts'
import { storeReading } from '../src/data/candidate.ts'
import type { Candidate } from '../src/pipeline/find-reading.ts'
import { createClaim, deleteClaim, storeClaimTree, updateClaimText } from '../src/data/claim.ts'
import { createRun, deleteRun } from '../src/data/run.ts'
import { upsertWork } from '../src/data/work.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

let ctx: TestDb

beforeEach(async () => {
  ctx = await createTestDb()
})

afterEach(async () => {
  await ctx.client.close()
})

describe('bookmarks', () => {
  it('keep their original text after the argument is restructured', async () => {
    const [row] = await ctx.db
      .insert(users)
      .values({ workosUserId: 'wos_alice' })
      .returning({ id: users.id })
    const alice = row.id

    const arg = await createArgument(ctx.db, alice, 'Coffee', 'Coffee is healthy.')
    const claim = await createClaim(ctx.db, alice, arg, 'Coffee is healthy.')
    const queries = ['coffee health outcomes', 'caffeine cohort']
    const run = await createRun(ctx.db, alice, claim, queries)
    const work = await upsertWork(ctx.db, alice, 'W1', '10.1000/x', 'A cohort study')
    const bookmark = await createBookmark(ctx.db, alice, run, work, {
      claim: 'Coffee is healthy.',
      queries,
    })

    await updateClaimText(ctx.db, alice, claim, 'Coffee is harmful.')
    await deleteRun(ctx.db, alice, run)
    await deleteClaim(ctx.db, alice, claim)

    const kept = await getBookmark(ctx.db, alice, bookmark)
    expect(kept, 'bookmark must survive the restructure').toBeDefined()
    expect(kept?.runId).toBeNull()
    expect(kept?.snapshot).toEqual({ claim: 'Coffee is healthy.', queries })
  })

  it('a claim with sub-claims has a provenance claim path of its own text only', async () => {
    const [row] = await ctx.db.insert(users).values({ workosUserId: 'wos_alice' }).returning({ id: users.id })
    const alice = row.id
    const arg = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')
    const ids = await storeClaimTree(ctx.db, alice, arg, [
      { id: 'c1', text: 'Coffee improves focus.', evidence: 'source', note: '', recency: 'either', sub_claims: ['Caffeine blocks adenosine.'] },
    ])
    const claim = ids.get('c1')!
    const runId = await storeReading(ctx.db, alice, claim, {
      queries: ['q'],
      candidates: [candidateWith('k1', 'W300', '')],
      selected: [{ item: candidateWith('k1', 'W300', ''), why: 'on point' }],
      fallbackSearches: [],
    }, { planModel: 'm', planEffort: 'low', selectModel: 'm', selectEffort: 'low' })

    const bookmark = await createBookmarkForCandidate(ctx.db, alice, runId, 'W300')
    const kept = await getBookmark(ctx.db, alice, bookmark)
    expect(kept?.snapshot).toMatchObject({ provenance: { claimPath: ['Coffee improves focus.'] } })
  })

  it('bookmarks a candidate whose OpenAlex id differs from the stored work with the same DOI, and a repeated post returns the same bookmark', async () => {
    const [row] = await ctx.db.insert(users).values({ workosUserId: 'wos_alice' }).returning({ id: users.id })
    const alice = row.id
    const arg = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')
    const claim = await createClaim(ctx.db, alice, arg, 'Coffee improves focus.')
    const runId = await storeReading(ctx.db, alice, claim, {
      queries: ['q'],
      candidates: [candidateWith('k1', 'W100', '10.1/same'), candidateWith('k2', 'W200', '10.1/same')],
      selected: [{ item: candidateWith('k2', 'W200', '10.1/same'), why: 'on point' }],
      fallbackSearches: [],
    }, { planModel: 'm', planEffort: 'low', selectModel: 'm', selectEffort: 'low' })

    const bookmark = await createBookmarkForCandidate(ctx.db, alice, runId, 'W200')
    expect(await createBookmarkForCandidate(ctx.db, alice, runId, 'W200')).toBe(bookmark)
    const kept = await getBookmark(ctx.db, alice, bookmark)
    expect(kept?.snapshot).toMatchObject({ openalexId: 'W200', claimText: 'Coffee improves focus.' })
  })

  it('a bookmark creates one work_link to its work, and a repeated post adds no second link', async () => {
    const [row] = await ctx.db.insert(users).values({ workosUserId: 'wos_bob' }).returning({ id: users.id })
    const bob = row.id
    const arg = await createArgument(ctx.db, bob, 'Tea', 'Tea calms.')
    const claim = await createClaim(ctx.db, bob, arg, 'Tea calms.')
    const runId = await storeReading(ctx.db, bob, claim, {
      queries: ['q'],
      candidates: [candidateWith('k1', 'W300', '10.1/tea')],
      selected: [{ item: candidateWith('k1', 'W300', '10.1/tea'), why: 'on point' }],
      fallbackSearches: [],
    }, { planModel: 'm', planEffort: 'low', selectModel: 'm', selectEffort: 'low' })

    const bookmark = await createBookmarkForCandidate(ctx.db, bob, runId, 'W300')
    await createBookmarkForCandidate(ctx.db, bob, runId, 'W300')
    const links = await ctx.client.query<{ bookmark_id: number; work_id: number }>(
      'select bookmark_id, work_id from work_link where owner_id = $1 and bookmark_id is not null',
      [bob],
    )
    const bookmarkedWork = (await getBookmark(ctx.db, bob, bookmark))?.workId
    expect(links.rows).toEqual([{ bookmark_id: bookmark, work_id: bookmarkedWork }])
  })
})

describe('bookmark snapshots of the work type and citation count', () => {
  it('keep the candidate’s type and count, and a blank type or missing count as none', async () => {
    const [row] = await ctx.db.insert(users).values({ workosUserId: 'wos_dan' }).returning({ id: users.id })
    const dan = row.id
    const arg = await createArgument(ctx.db, dan, 'Tea', 'Tea calms.')
    const claim = await createClaim(ctx.db, dan, arg, 'Tea calms.')
    const typed = { ...candidateWith('k1', 'W400', '10.1/typed'), type: 'Journal article', citations: 412 }
    const blank = { ...candidateWith('k2', 'W401', '10.1/blank'), type: '', citations: null }
    const runId = await storeReading(ctx.db, dan, claim, {
      queries: ['q'],
      candidates: [typed, blank],
      selected: [{ item: typed, why: 'on point' }, { item: blank, why: 'also' }],
      fallbackSearches: [],
    }, { planModel: 'm', planEffort: 'low', selectModel: 'm', selectEffort: 'low' })

    const typedBookmark = await createBookmarkForCandidate(ctx.db, dan, runId, 'W400')
    const blankBookmark = await createBookmarkForCandidate(ctx.db, dan, runId, 'W401')
    expect((await getBookmark(ctx.db, dan, typedBookmark))?.snapshot).toMatchObject({ type: 'Journal article', citations: 412 })
    expect((await getBookmark(ctx.db, dan, blankBookmark))?.snapshot).toMatchObject({ type: null, citations: null })
  })
})

describe('bookmarks of candidates that share a DOI', () => {
  it('F2: two candidates of one run with the same DOI and different OpenAlex ids get their own bookmarks, both linked to the shared work', async () => {
    const [row] = await ctx.db.insert(users).values({ workosUserId: 'wos_carol' }).returning({ id: users.id })
    const carol = row.id
    const arg = await createArgument(ctx.db, carol, 'Coffee', 'Coffee helps.')
    const claim = await createClaim(ctx.db, carol, arg, 'Coffee improves focus.')
    const a = { ...candidateWith('ka', 'W-A', '10.1/same'), title: 'Record A' }
    const b = { ...candidateWith('kb', 'W-B', '10.1/same'), title: 'Record B' }
    const runId = await storeReading(ctx.db, carol, claim, {
      queries: ['q'],
      candidates: [a, b],
      selected: [{ item: a, why: 'on point' }],
      fallbackSearches: [],
    }, { planModel: 'm', planEffort: 'low', selectModel: 'm', selectEffort: 'low' })

    const idA = await createBookmarkForCandidate(ctx.db, carol, runId, 'W-A')
    const idB = await createBookmarkForCandidate(ctx.db, carol, runId, 'W-B')
    expect(idB).not.toBe(idA)
    expect((await getBookmark(ctx.db, carol, idA))?.snapshot).toMatchObject({ openalexId: 'W-A', title: 'Record A' })
    expect((await getBookmark(ctx.db, carol, idB))?.snapshot).toMatchObject({ openalexId: 'W-B', title: 'Record B' })
    expect(await createBookmarkForCandidate(ctx.db, carol, runId, 'W-B')).toBe(idB)

    const links = await ctx.client.query<{ bookmark_id: number; work_id: number }>(
      'select bookmark_id, work_id from work_link where owner_id = $1 and bookmark_id is not null order by bookmark_id',
      [carol],
    )
    expect(links.rows.map((r) => r.bookmark_id)).toEqual([idA, idB])
    expect(links.rows[0].work_id).toBe(links.rows[1].work_id)
  })
})

function candidateWith(id: string, openalexId: string, doi: string): Candidate {
  return {
    id,
    type: '',
    title: `Title ${id}`,
    authors: 'A. Author',
    year: '2020',
    venue: 'Venue',
    citations: 3,
    abstract: 'Abstract',
    url: `https://openalex.org/${openalexId}`,
    doi,
    accessLabel: 'open access',
    openalexId,
  }
}
