import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
const id = () => integer('id').primaryKey().generatedByDefaultAsIdentity()

// One row per owner (a tenant). It is created on the WorkOS user's first sign-in; workos_user_id is that user's ID.
export const users = pgTable('users', {
  id: id(),
  workosUserId: text('workos_user_id').notNull().unique(),
  createdAt: createdAt(),
})

export const argument = pgTable(
  'argument',
  {
    id: id(),
    ownerId: integer('owner_id').notNull().references(() => users.id),
    title: text('title').notNull(),
    text: text('text').notNull(),
    // The structure stage source ({ cached, calledAt }) of the run that stored this argument's claim tree. Null when none was recorded.
    structureSourceJson: jsonb('structure_source_json'),
    createdAt: createdAt(),
  },
  (t) => [index('argument_owner').on(t.ownerId)],
)

export const claim = pgTable(
  'claim',
  {
    id: id(),
    ownerId: integer('owner_id').notNull().references(() => users.id),
    argumentId: integer('argument_id').notNull().references(() => argument.id),
    text: text('text').notNull(),
    evidence: text('evidence'),
    note: text('note'),
    recency: text('recency'),
    // The wording of the claims this claim supports, at most 8, in stored order. They are sent as search context.
    subClaimTexts: text('sub_claim_texts').array().notNull().default(sql`'{}'::text[]`),
    createdAt: createdAt(),
  },
  (t) => [index('claim_owner').on(t.ownerId), index('claim_argument').on(t.argumentId)],
)

export const run = pgTable(
  'run',
  {
    id: id(),
    ownerId: integer('owner_id').notNull().references(() => users.id),
    claimId: integer('claim_id').notNull().references(() => claim.id),
    promptVersion: text('prompt_version'),
    planModel: text('plan_model'),
    planEffort: text('plan_effort'),
    selectModel: text('select_model'),
    selectEffort: text('select_effort'),
    queriesJson: jsonb('queries_json').notNull(),
    fallbackJson: jsonb('fallback_json'),
    // The sub-claim texts sent as context to the plan and select stages. Null for runs saved before this column.
    subClaimsJson: jsonb('sub_claims_json'),
    // Where each stage's reply came from: { plan, select } with cached and calledAt, select null when there were no candidates. Null for runs saved before this column.
    stageSourcesJson: jsonb('stage_sources_json'),
    createdAt: createdAt(),
  },
  (t) => [index('run_owner').on(t.ownerId), index('run_claim').on(t.claimId)],
)

export const work = pgTable(
  'work',
  {
    id: id(),
    ownerId: integer('owner_id').notNull().references(() => users.id),
    openalexId: text('openalex_id').notNull(),
    doi: text('doi'),
    title: text('title').notNull(),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('work_owner_openalex').on(t.ownerId, t.openalexId),
    uniqueIndex('work_owner_doi').on(t.ownerId, t.doi).where(sql`${t.doi} is not null`),
  ],
)

export const bookmark = pgTable(
  'bookmark',
  {
    id: id(),
    ownerId: integer('owner_id').notNull().references(() => users.id),
    runId: integer('run_id').references(() => run.id, { onDelete: 'set null' }),
    workId: integer('work_id').notNull().references(() => work.id),
    snapshotJson: jsonb('snapshot_json').notNull(),
    status: text('status'),
    createdAt: createdAt(),
  },
  (t) => [index('bookmark_owner').on(t.ownerId)],
)

// A dated note the owner wrote on a bookmark. Notes go with their bookmark.
export const bookmarkNote = pgTable(
  'bookmark_note',
  {
    id: id(),
    ownerId: integer('owner_id').notNull().references(() => users.id),
    bookmarkId: integer('bookmark_id').notNull().references(() => bookmark.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    savedAt: timestamp('saved_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('bookmark_note_owner').on(t.ownerId), index('bookmark_note_bookmark').on(t.bookmarkId)],
)

// The model and effort one owner chose for one pipeline stage. A missing row means the env default applies.
export const stageSetting = pgTable(
  'stage_setting',
  {
    id: id(),
    ownerId: integer('owner_id').notNull().references(() => users.id),
    stage: text('stage').notNull(),
    model: text('model').notNull(),
    effort: text('effort').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('stage_setting_owner_stage').on(t.ownerId, t.stage)],
)

export const runCandidate = pgTable(
  'run_candidate',
  {
    id: id(),
    ownerId: integer('owner_id').notNull().references(() => users.id),
    runId: integer('run_id').notNull().references(() => run.id),
    candidateKey: text('candidate_key').notNull(),
    workId: integer('work_id').notNull().references(() => work.id),
    selected: boolean('selected').notNull().default(false),
    reason: text('reason'),
    snapshotJson: jsonb('snapshot_json').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('run_candidate_owner').on(t.ownerId),
    uniqueIndex('run_candidate_run_key').on(t.runId, t.candidateKey),
  ],
)

// Links one work to a claim that returned it, or to a bookmark of it. Exactly one of claim_id and
// bookmark_id is set; the check constraint enforces that.
export const workLink = pgTable(
  'work_link',
  {
    id: id(),
    ownerId: integer('owner_id').notNull().references(() => users.id),
    workId: integer('work_id').notNull().references(() => work.id),
    claimId: integer('claim_id').references(() => claim.id, { onDelete: 'cascade' }),
    bookmarkId: integer('bookmark_id').references(() => bookmark.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    index('work_link_owner').on(t.ownerId),
    uniqueIndex('work_link_claim_work').on(t.claimId, t.workId).where(sql`${t.claimId} is not null`),
    uniqueIndex('work_link_bookmark_work').on(t.bookmarkId, t.workId).where(sql`${t.bookmarkId} is not null`),
    check('work_link_one_target', sql`(${t.claimId} is null) <> (${t.bookmarkId} is null)`),
  ],
)

// A passage of an argument's text, as a range of UTF-16 offsets (the offsets String.slice reads) with the quote
// it covered when it was made. Status is `found` while the quote still appears in the argument's text and `lost`
// once it does not; a lost span keeps its quote, and nothing deletes it.
export const span = pgTable(
  'span',
  {
    id: id(),
    ownerId: integer('owner_id').notNull().references(() => users.id),
    argumentId: integer('argument_id').notNull().references(() => argument.id, { onDelete: 'cascade' }),
    startOffset: integer('start_offset').notNull(),
    endOffset: integer('end_offset').notNull(),
    quote: text('quote').notNull(),
    status: text('status').notNull().default('found'),
    createdAt: createdAt(),
  },
  (t) => [
    index('span_owner').on(t.ownerId),
    index('span_argument').on(t.argumentId),
    // One span per range of an argument. Two spans over one range would split its links, so the database refuses it.
    uniqueIndex('span_argument_range').on(t.argumentId, t.startOffset, t.endOffset),
    check('span_status', sql`${t.status} in ('found', 'lost')`),
    check('span_range', sql`${t.startOffset} >= 0 and ${t.endOffset} > ${t.startOffset}`),
  ],
)

// Links one span to a claim or to a bookmark that rests on it. Exactly one of claim_id and bookmark_id is set.
// A span can link to any number of claims and bookmarks, and each of them to any number of spans.
export const spanLink = pgTable(
  'span_link',
  {
    id: id(),
    ownerId: integer('owner_id').notNull().references(() => users.id),
    spanId: integer('span_id').notNull().references(() => span.id, { onDelete: 'cascade' }),
    claimId: integer('claim_id').references(() => claim.id, { onDelete: 'cascade' }),
    bookmarkId: integer('bookmark_id').references(() => bookmark.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    index('span_link_owner').on(t.ownerId),
    uniqueIndex('span_link_claim').on(t.spanId, t.claimId).where(sql`${t.claimId} is not null`),
    uniqueIndex('span_link_bookmark').on(t.spanId, t.bookmarkId).where(sql`${t.bookmarkId} is not null`),
    check('span_link_one_target', sql`(${t.claimId} is null) <> (${t.bookmarkId} is null)`),
  ],
)

// A model reply kept under its cache key, per owner. The key is a hash of the model, the effort and the full input
// text, so a changed prompt or setting is a new key. Only the reply text is stored: no key or request header is.
export const modelCache = pgTable(
  'model_cache',
  {
    id: id(),
    ownerId: integer('owner_id').notNull().references(() => users.id),
    stage: text('stage').notNull(),
    key: text('key').notNull(),
    response: text('response').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('model_cache_owner_key').on(t.ownerId, t.key)],
)
