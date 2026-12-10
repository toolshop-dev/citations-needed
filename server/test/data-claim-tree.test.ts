import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createArgument } from '../src/data/argument.ts'
import { getClaim, storeClaimTree, type TreeClaim } from '../src/data/claim.ts'
import { NotFoundError } from '../src/data/errors.ts'
import { claim, users } from '../src/db/schema.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

let ctx: TestDb

beforeEach(async () => {
  ctx = await createTestDb()
})

afterEach(async () => {
  await ctx.client.close()
})

async function addUser(username: string): Promise<number> {
  const [row] = await ctx.db.insert(users).values({ username, passwordHash: 'not-used' }).returning({ id: users.id })
  return row.id
}

const node = (id: string, text: string, sub_claims: string[] = []): TreeClaim => ({
  id,
  text,
  evidence: 'statistic',
  note: 'a note',
  recency: 'recent',
  sub_claims,
})

describe('storeClaimTree', () => {
  it('stores every claim once with its sub-claim texts, and no parent link', async () => {
    const alice = await addUser('alice')
    const argument = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')

    const ids = await storeClaimTree(ctx.db, alice, argument, [
      node('c1', 'Coffee improves focus.', ['Caffeine blocks adenosine.', 'Caffeine lifts alertness.']),
      node('c2', 'Caffeine blocks adenosine.'),
    ])

    expect([...ids.keys()]).toEqual(['c1', 'c2'])
    const first = await getClaim(ctx.db, alice, ids.get('c1')!)
    expect(first).toMatchObject({
      argumentId: argument,
      text: 'Coffee improves focus.',
      subClaimTexts: ['Caffeine blocks adenosine.', 'Caffeine lifts alertness.'],
      evidence: 'statistic',
      note: 'a note',
      recency: 'recent',
    })
    expect(first, 'a claim carries no parent link').not.toHaveProperty('parentId')
    expect((await getClaim(ctx.db, alice, ids.get('c2')!))?.subClaimTexts).toEqual([])
  })

  it('refuses an argument the owner does not hold, and writes no claim', async () => {
    const alice = await addUser('alice')
    const bob = await addUser('bob')
    const argument = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')

    await expect(storeClaimTree(ctx.db, bob, argument, [node('c1', 'Bob claim.')])).rejects.toBeInstanceOf(
      NotFoundError,
    )
    expect(await ctx.db.select({ id: claim.id }).from(claim)).toEqual([])
  })

  it('a second owner cannot read the claim by id', async () => {
    const alice = await addUser('alice')
    const bob = await addUser('bob')
    const argument = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')
    const ids = await storeClaimTree(ctx.db, alice, argument, [node('c1', 'Coffee improves focus.')])

    expect(await getClaim(ctx.db, bob, ids.get('c1')!)).toBeUndefined()
  })
})

describe('getClaim sub-claim texts', () => {
  it('returns the sub-claim texts stored on the claim, in stored order', async () => {
    const alice = await addUser('alice')
    const argument = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')
    const subs = Array.from({ length: 8 }, (_, i) => `Sub ${i + 1}.`)
    const ids = await storeClaimTree(ctx.db, alice, argument, [node('root', 'Root.', subs)])

    expect((await getClaim(ctx.db, alice, ids.get('root')!))?.subClaimTexts).toEqual(subs)
  })
})
