// Binds the OpenAlex adapter to the find-reading stage: a pipeline Search that returns records in the prototype's shape.
import { logger, errorFields } from '../log.ts'
import type { Search, Work as PipelineWork } from '../pipeline/find-reading.ts'
import { OpenAlexError, type JsonGet } from './client.ts'
import type { OpenAlexConfig } from './config.ts'
import { keywordSearch, semanticSearch } from './search.ts'
import { workTypeLabel, type Work } from './work.ts'

export const OPEN_ACCESS_LABEL = 'open access'
export const CLOSED_ACCESS_LABEL = 'publisher page (check your access)'

/** Maps one adapter record to the record the pipeline's prompts and candidates use. */
export function toPipelineWork(work: Work): PipelineWork {
  return {
    type: workTypeLabel(work.type, work.sourceType),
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
 * Each call is logged once: a failure with the service's message and status, a success as a summary.
 * The request URL is never logged; it holds api_key and mailto.
 */
export function createPipelineSearch(get: JsonGet, config: OpenAlexConfig): Search {
  return async (query, mode, fromYear, operation = mode) => {
    try {
      const found =
        mode === 'keyword'
          ? await keywordSearch(get, config, query, fromYear)
          : await semanticSearch(get, config, query, fromYear)
      logger.info('OpenAlex call completed', { service: 'openalex', operation, results: found.length })
      return found.map(toPipelineWork)
    } catch (error) {
      // The query is the search text sent, which the log may name; the URL that carries the key is never logged.
      logger.error('OpenAlex call failed', {
        service: 'openalex',
        operation,
        query,
        ...errorFields(error),
        ...(error instanceof OpenAlexError
          ? { kind: error.kind, serviceCode: error.serviceCode, serviceMessage: error.serviceMessage, body: error.body }
          : {}),
      })
      throw error
    }
  }
}
