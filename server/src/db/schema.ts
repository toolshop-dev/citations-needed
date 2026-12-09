import { pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

export const argumentsTable = pgTable('arguments', {
  id: uuid('id').primaryKey().defaultRandom(),
  owner: text('owner').notNull(),
  title: text('title').notNull(),
  text: text('text').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})
