import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { OpenAlexError, type JsonGet } from '../src/openalex/client.ts'
import { openAlexConfig } from '../src/openalex/config.ts'
import {
  CLOSED_ACCESS_LABEL,
  createPipelineSearch,
  OPEN_ACCESS_LABEL,
  toPipelineWork,
} from '../src/openalex/pipeline-search.ts'
import { parseWork } from '../src/openalex/work.ts'

type Query = ReadonlyArray<readonly [string, string]>

const recorded = JSON.parse(readFileSync(path.resolve(import.meta.dirname, 'fixtures/openalex-work-full.json'), 'utf8'))
const config = openAlexConfig({ OPENALEX_MAILTO: 'pool@example.test' })

function fakeGet(respond: (query: Query) => unknown) {
  const calls: Array<{ url: string; query: Query }> = []
  const get: JsonGet = async (url, query) => {
    calls.push({ url, query: query.map(([k, v]) => [k, v] as [string, string]) })
    return respond(query)
  }
  return { get, calls }
}

function param(query: Query, key: string): string | undefined {
  return query.find(([name]) => name === key)?.[1]
}

describe('createPipelineSearch', () => {
  it('keyword mode calls OpenAlex search, semantic mode calls OpenAlex semantic search', async () => {
    const { get, calls } = fakeGet(() => ({ results: [] }))
    const search = createPipelineSearch(get, config)

    await search('solar panels', 'keyword')
    await search('solar panels', 'semantic')

    expect(calls.map((c) => param(c.query, 'search') !== undefined)).toEqual([true, false])
    expect(param(calls[0].query, 'search')).toBe('solar panels')
    expect(param(calls[1].query, 'search.semantic')).toBe('solar panels')
  })

  it('passes fromYear as a publication-date filter, and omits it when absent', async () => {
    const { get, calls } = fakeGet(() => ({ results: [] }))
    const search = createPipelineSearch(get, config)

    await search('q', 'keyword', 2021)
    await search('q', 'keyword')

    expect(param(calls[0].query, 'filter')).toBe('from_publication_date:2021-01-01')
    expect(param(calls[1].query, 'filter')).toBeUndefined()
  })

  it('semantic recent search sends no date filter and drops a work older than fromYear', async () => {
    const { get, calls } = fakeGet(() => ({
      results: [
        { ...recorded, title: 'Older semantic work', publication_year: 2019 },
        { ...recorded, title: 'Newer semantic work', publication_year: 2022 },
      ],
    }))
    const found = await createPipelineSearch(get, config)('q', 'semantic', 2021)

    expect(param(calls[0].query, 'filter')).toBeUndefined()
    expect(found.map((work) => work.title)).toEqual(['Newer semantic work'])
  })

  it('returns the recorded work in the prototype record shape, with its OpenAlex id', async () => {
    const { get } = fakeGet(() => ({ results: [recorded] }))
    const [found] = await createPipelineSearch(get, config)('q', 'keyword')

    expect(found).toEqual({
      type: 'Journal article',
      title: 'Example Study of Sample Things',
      authors: 'Ada Lovelace, Alan Turing',
      year: '2019',
      venue: 'Journal of Examples',
      citations: 412,
      abstract: 'This Sample is works.',
      url: 'https://doi.org/10.1000/example.2019.001',
      doi: '10.1000/example.2019.001',
      accessLabel: OPEN_ACCESS_LABEL,
      openalexId: 'W2741809807',
    })
  })

  it('gives the candidate the work type label, and an empty type when OpenAlex sends none', () => {
    expect(toPipelineWork(parseWork({ ...recorded, type: 'article' })!).type).toBe('Journal article')
    expect(toPipelineWork(parseWork({ ...recorded, type: 'book-chapter' })!).type).toBe('Book chapter')
    expect(toPipelineWork(parseWork({ ...recorded, type: undefined })!).type).toBe('')
  })

  it('labels an article by its source, so a conference paper is not called a journal article', () => {
    const conference = { ...recorded, primary_location: { source: { display_name: 'Proc. Example Conf', type: 'conference' } } }
    expect(toPipelineWork(parseWork(conference)!).type).toBe('Conference paper')
    expect(toPipelineWork(parseWork({ ...recorded, primary_location: null })!).type).toBe('Article')
  })

  it('links a record without a DOI to its OpenAlex page, and labels closed access', () => {
    const work = parseWork({
      ...recorded,
      doi: null,
      publication_year: undefined,
      open_access: { is_oa: false },
      primary_location: null,
      abstract_inverted_index: null,
    })
    expect(work).toBeDefined()
    const mapped = toPipelineWork(work!)

    expect(mapped.url).toBe('https://openalex.org/W2741809807')
    expect(mapped.doi).toBe('')
    expect(mapped.year).toBe('')
    expect(mapped.venue).toBe('')
    expect(mapped.abstract).toBe('')
    expect(mapped.accessLabel).toBe(CLOSED_ACCESS_LABEL)
  })

  it('lets an OpenAlex failure reach the caller, so the route can answer with an error', async () => {
    const failure = new OpenAlexError('status', 'OpenAlex returned HTTP 503', 503)
    const search = createPipelineSearch(async () => {
      throw failure
    }, config)

    await expect(search('q', 'keyword')).rejects.toBe(failure)
  })
})

describe('createPipelineSearch: the failure line', () => {
  it('names the query text that was sent, so the failed search can be found in the log', async () => {
    const lines: string[] = []
    const errors = vi.spyOn(console, 'error').mockImplementation((line: unknown) => {
      lines.push(String(line))
    })
    const search = createPipelineSearch(async () => {
      throw new OpenAlexError('status', 'OpenAlex returned HTTP 503', 503)
    }, config)
    await search('caffeine attention', 'keyword').catch(() => undefined)
    errors.mockRestore()
    const failure = lines.find((line) => line.includes('OpenAlex call failed'))
    expect(failure).toBeDefined()
    expect(failure).toContain('caffeine attention')
  })
})
