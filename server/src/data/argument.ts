import { and, asc, eq } from 'drizzle-orm'
import type { Database } from '../db/client.ts'
import { argument } from '../db/schema.ts'

export async function createArgument(
  db: Database,
  ownerId: number,
  title: string,
  text: string,
): Promise<number> {
  const [row] = await db
    .insert(argument)
    .values({ ownerId, title, text })
    .returning({ id: argument.id })
  return row.id
}

export function listArguments(db: Database, ownerId: number) {
  return db
    .select({
      id: argument.id,
      ownerId: argument.ownerId,
      title: argument.title,
      text: argument.text,
      createdAt: argument.createdAt,
    })
    .from(argument)
    .where(eq(argument.ownerId, ownerId))
    .orderBy(asc(argument.id))
}

export async function getArgument(db: Database, ownerId: number, id: number) {
  const [found] = await db
    .select({
      id: argument.id,
      ownerId: argument.ownerId,
      title: argument.title,
      text: argument.text,
      createdAt: argument.createdAt,
    })
    .from(argument)
    .where(and(eq(argument.ownerId, ownerId), eq(argument.id, id)))
  return found
}
