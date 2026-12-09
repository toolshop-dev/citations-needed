// Binds the OpenAlex adapter to the find-reading stage: a pipeline Search that returns records in the prototype's shape.
import type { Search, Work as PipelineWork } from '../pipeline/find-reading.ts'
import type { JsonGet } from './client.ts'
import type { OpenAlexConfig } from './config.ts'
import { keywordSearch, semanticSearch } from './search.ts'
import type { Work } from './work.ts'

export const OPEN_ACCESS_LABEL = 'open access'
export const CLOSED_ACCESS_LABEL = 'publisher page (check your access)'

/** Maps one adapter record to the record the pipeline's prompts and candidates use. */
export function toPipelineWork(work: Work): PipelineWork {
  return {
    type: '',
    title: work.title,
    authors: work.authors.join(', '),
    year: work.year === null ? '' : String(work.year),
    venue: work.venue ?? '',
    citations: work.citations,
    abstract: work.abstractText ?? '',
    url: work.doi ? `https://doi.org/${work.doi}` : `https://openalex.org/${work.openalexId}`,
    doi: work.doi ?? '',
    accessLabel: work.isOa ? OPEN_ACCESS_LABEL : CLOSED_ACCESS_LABEL,
    openalexId: work.openalexId,
  }
}

/**
 * The find-reading stage's search: keyword mode calls OpenAlex search, semantic mode calls
 * OpenAlex semantic search. Failures are thrown, so the caller sees them (the route answers 502).
 */
export function createPipelineSearch(get: JsonGet, config: OpenAlexConfig): Search {
  return async (query, mode, fromYear) => {
    const found =
      mode === 'keyword'
        ? await keywordSearch(get, config, query, fromYear)
        : await semanticSearch(get, config, query, fromYear)
    return found.map(toPipelineWork)
  }
}
