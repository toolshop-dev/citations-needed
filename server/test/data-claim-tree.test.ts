import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createArgument } from '../src/data/argument.ts'
import { getClaim, listChildClaimTexts, storeClaimTree, type TreeClaim } from '../src/data/claim.ts'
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

const node = (id: string, parent_id: string | null, text: string): TreeClaim => ({
  id,
  parent_id,
  text,
  evidence: 'statistic',
  note: 'a note',
  recency: 'recent',
})

describe('storeClaimTree', () => {
  it('stores every claim and links each child to its parent, whatever order the tree is listed in', async () => {
    const alice = await addUser('alice')
    const argument = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')

    const ids = await storeClaimTree(ctx.db, alice, argument, [
      node('c2', 'c1', 'Caffeine blocks adenosine.'),
      node('c1', null, 'Coffee improves focus.'),
    ])

    expect([...ids.keys()]).toEqual(['c2', 'c1'])
    const child = await getClaim(ctx.db, alice, ids.get('c2')!)
    expect(child).toMatchObject({
      argumentId: argument,
      parentId: ids.get('c1'),
      text: 'Caffeine blocks adenosine.',
      evidence: 'statistic',
      note: 'a note',
      recency: 'recent',
    })
    expect((await getClaim(ctx.db, alice, ids.get('c1')!))?.parentId).toBeNull()
  })

  it('refuses an argument the owner does not hold, and writes no claim', async () => {
    const alice = await addUser('alice')
    const bob = await addUser('bob')
    const argument = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')

    await expect(storeClaimTree(ctx.db, bob, argument, [node('c1', null, 'Bob claim.')])).rejects.toBeInstanceOf(
      NotFoundError,
    )
    expect(await ctx.db.select({ id: claim.id }).from(claim)).toEqual([])
  })

  it('a second owner cannot read the claim by id', async () => {
    const alice = await addUser('alice')
    const bob = await addUser('bob')
    const argument = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')
    const ids = await storeClaimTree(ctx.db, alice, argument, [node('c1', null, 'Coffee improves focus.')])

    expect(await getClaim(ctx.db, bob, ids.get('c1')!)).toBeUndefined()
  })
})

describe('listChildClaimTexts', () => {
  it('returns the direct sub-claims in stored order, at most the limit', async () => {
    const alice = await addUser('alice')
    const argument = await createArgument(ctx.db, alice, 'Coffee', 'Coffee helps.')
    const tree: TreeClaim[] = [node('root', null, 'Root.')]
    for (let i = 1; i <= 10; i++) tree.push(node(`s${i}`, 'root', `Sub ${i}.`))
    tree.push(node('grand', 's1', 'Grandchild.'))
    const ids = await storeClaimTree(ctx.db, alice, argument, tree)

    const texts = await listChildClaimTexts(ctx.db, alice, ids.get('root')!, 8)

    expect(texts).toEqual(['Sub 1.', 'Sub 2.', 'Sub 3.', 'Sub 4.', 'Sub 5.', 'Sub 6.', 'Sub 7.', 'Sub 8.'])
  })
})
