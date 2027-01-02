export const ABSTRACT_CHAR_LIMIT = 600

export type Work = {
  title: string
  // OpenAlex's work type, as it sends it (for example "article"), or null when it sends none.
  type: string | null
  // The type of the primary location's source ("journal", "conference", "repository", ...), or null when it sends none.
  sourceType: string | null
  authors: string[]
  year: number | null
  venue: string | null
  citations: number
  doi: string | null
  openalexId: string
  isOa: boolean
  abstractText: string | null
}

// The labels the screens show for OpenAlex's work types. "Journal article" is the only article label on the pen; the rest
// are this list's own wording. A type not listed here is shown with its words capitalised, so a new OpenAlex type still reads.
const WORK_TYPE_LABELS: Record<string, string> = {
  review: 'Review article',
  book: 'Book',
  'book-chapter': 'Book chapter',
  dataset: 'Dataset',
  dissertation: 'Dissertation',
  editorial: 'Editorial',
  letter: 'Letter',
  preprint: 'Preprint',
  report: 'Report',
}

// OpenAlex's "article" also covers conference papers and repository items, so its label depends on the source's type.
// Any other source (or none) gets the plain "Article".
const ARTICLE_LABELS: Record<string, string> = {
  journal: 'Journal article',
  conference: 'Conference paper',
}

/**
 * The label for an OpenAlex work type, or '' when there is no type. sourceType is the primary location's source type;
 * only an "article" uses it.
 */
export function workTypeLabel(type: string | null, sourceType: string | null): string {
  if (type === null) return ''
  if (type === 'article') {
    return sourceType !== null && Object.hasOwn(ARTICLE_LABELS, sourceType) ? ARTICLE_LABELS[sourceType] : 'Article'
  }
  if (Object.hasOwn(WORK_TYPE_LABELS, type)) return WORK_TYPE_LABELS[type]
  const words = type.replace(/-/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

type Json = Record<string, unknown>

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function nonEmpty(text: unknown): string | undefined {
  if (typeof text !== 'string') return undefined
  const trimmed = text.trim()
  return trimmed === '' ? undefined : trimmed
}

function child(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined
}

/** Maps one OpenAlex work object to a Work. Returns undefined when there is no title. */
export function parseWork(value: unknown): Work | undefined {
  const title = nonEmpty(child(value, 'title')) ?? nonEmpty(child(value, 'display_name'))
  if (title === undefined) return undefined

  const authorships = child(value, 'authorships')
  const authors = Array.isArray(authorships)
    ? authorships.flatMap((item) => {
        const name = child(child(item, 'author'), 'display_name')
        return typeof name === 'string' ? [name] : []
      })
    : []

  const rawDoi = child(value, 'doi')
  const doi =
    typeof rawDoi === 'string'
      ? nonEmpty(rawDoi.replace(/^https?:\/\/doi\.org\//, ''))
      : undefined

  const rawId = child(value, 'id')
  const openalexId =
    typeof rawId === 'string' ? rawId.replace(/^https:\/\/openalex\.org\//, '') : ''

  const year = child(value, 'publication_year')
  const citations = child(value, 'cited_by_count')
  const abstractText = rebuildAbstract(child(value, 'abstract_inverted_index'))

  return {
    title,
    type: nonEmpty(child(value, 'type')) ?? null,
    sourceType: nonEmpty(child(child(child(value, 'primary_location'), 'source'), 'type')) ?? null,
    authors,
    year: typeof year === 'number' && Number.isInteger(year) && Math.abs(year) <= 2_147_483_647 ? year : null,
    venue: nonEmpty(child(child(child(value, 'primary_location'), 'source'), 'display_name')) ?? null,
    citations: typeof citations === 'number' && Number.isInteger(citations) && citations >= 0 ? citations : 0,
    doi: doi ?? null,
    openalexId,
    isOa: child(child(value, 'open_access'), 'is_oa') === true,
    abstractText:
      abstractText === undefined ? null : truncateChars(abstractText, ABSTRACT_CHAR_LIMIT),
  }
}

/** Rebuilds plain text from an OpenAlex abstract_inverted_index (word -> positions). */
export function rebuildAbstract(index: unknown): string | undefined {
  if (!isRecord(index)) return undefined
  const placed: Array<[number, string]> = []
  for (const [word, positions] of Object.entries(index)) {
    if (!Array.isArray(positions)) return undefined
    for (const position of positions) {
      if (typeof position === 'number' && Number.isInteger(position) && position >= 0) {
        placed.push([position, word])
      }
    }
  }
  if (placed.length === 0) return undefined
  placed.sort((a, b) => a[0] - b[0])
  return placed.map(([, word]) => word).join(' ')
}

/** Keeps the first `limit` code points of text. */
export function truncateChars(text: string, limit: number): string {
  return Array.from(text).slice(0, limit).join('')
}

/** Lowercases, turns punctuation into spaces and collapses whitespace. */
export function normaliseTitle(title: string): string {
  return Array.from(title, (c) => (/[\p{Alphabetic}\p{N}]/u.test(c) ? c.toLowerCase() : ' '))
    .join('')
    .split(/\s+/)
    .filter((word) => word !== '')
    .join(' ')
}

/** Keeps the first work for each (normalised title, year) pair. */
export function dedupe(works: Work[]): Work[] {
  const seen = new Set<string>()
  return works.filter((work) => {
    const key = JSON.stringify([normaliseTitle(work.title), work.year])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
