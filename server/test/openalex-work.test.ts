import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  dedupe,
  normaliseTitle,
  parseWork,
  rebuildAbstract,
  truncateChars,
  workTypeLabel,
} from '../src/openalex/work.ts'

const fixture = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, 'fixtures/openalex-work-full.json'), 'utf8'),
)

function titled(title: string, year: number) {
  return { title, type: null, sourceType: null, year, authors: [], venue: null, citations: 0, doi: null, openalexId: '', isOa: false, abstractText: null }
}

describe('OpenAlex work parsing', () => {
  it('parseWork reads the fields of the fixture, stripping the DOI and OpenAlex prefixes', () => {
    const work = parseWork(fixture)
    expect(work).toEqual({
      title: 'Example Study of Sample Things',
      type: 'article',
      sourceType: 'journal',
      authors: ['Ada Lovelace', 'Alan Turing'],
      year: 2019,
      venue: 'Journal of Examples',
      citations: 412,
      doi: '10.1000/example.2019.001',
      openalexId: 'W2741809807',
      isOa: true,
      abstractText: 'This Sample is works.',
    })
  })

  it('null and missing optional fields give null or defaults, and no title gives undefined', () => {
    const work = parseWork({
      id: 'https://openalex.org/W1',
      title: 'Only a title',
      doi: null,
      primary_location: null,
      authorships: [],
      abstract_inverted_index: null,
    })
    expect(work?.doi).toBeNull()
    expect(work?.venue).toBeNull()
    expect(work?.abstractText).toBeNull()
    expect(work?.year).toBeNull()
    expect(work?.isOa).toBe(false)
    expect(work?.citations).toBe(0)
    expect(work?.authors).toEqual([])
    expect(work?.type).toBeNull()
    expect(work?.sourceType).toBeNull()

    expect(parseWork({ id: 'https://openalex.org/W2' })).toBeUndefined()
  })

  it('a blank or non-text type is no type', () => {
    expect(parseWork({ title: 'T', type: '  ' })?.type).toBeNull()
    expect(parseWork({ title: 'T', type: 3 })?.type).toBeNull()
  })

  it('reads the primary location source type, and a blank or non-text one is no type', () => {
    const at = (source: unknown) => parseWork({ title: 'T', primary_location: { source } })?.sourceType
    expect(at({ display_name: 'Proc', type: 'conference' })).toBe('conference')
    expect(at({ display_name: 'Repo', type: ' ' })).toBeNull()
    expect(at({ display_name: 'Repo', type: 3 })).toBeNull()
    expect(at(undefined)).toBeNull()
  })

  it('an article takes its label from its source: a journal is a journal article, a conference paper is a conference paper, and any other source is a plain article', () => {
    expect(workTypeLabel('article', 'journal')).toBe('Journal article')
    expect(workTypeLabel('article', 'conference')).toBe('Conference paper')
    expect(workTypeLabel('article', 'repository')).toBe('Article')
    expect(workTypeLabel('article', 'book series')).toBe('Article')
    expect(workTypeLabel('article', null)).toBe('Article')
    // Not an own property of the label table, so it is not a label.
    expect(workTypeLabel('article', 'constructor')).toBe('Article')
  })

  it('other work types keep their label whatever the source is', () => {
    expect(workTypeLabel('book-chapter', 'conference')).toBe('Book chapter')
    expect(workTypeLabel('review', 'journal')).toBe('Review article')
    // A type this list does not name still reads as words, not as an OpenAlex slug.
    expect(workTypeLabel('peer-review', null)).toBe('Peer review')
    expect(workTypeLabel('other', null)).toBe('Other')
    // Not an own property of the label table, so it is not a label.
    expect(workTypeLabel('constructor', null)).toBe('Constructor')
  })

  it('workTypeLabel gives an empty string for no type, so the pipeline and its prompts show none', () => {
    expect(workTypeLabel(null, 'journal')).toBe('')
    expect(workTypeLabel(null, null)).toBe('')
  })

  it('rebuildAbstract puts words in position order', () => {
    const index = { the: [0, 3], cat: [1], sat: [2], 'mat.': [4] }
    expect(rebuildAbstract(index)).toBe('the cat sat the mat.')
  })

  it('abstracts are cut to 600 code points, including multi-byte text', () => {
    const ascii = parseWork({ title: 't', abstract_inverted_index: { ['a'.repeat(1000)]: [0] } })
    expect(Array.from(ascii?.abstractText ?? '')).toHaveLength(600)

    const multibyte = parseWork({ title: 't', abstract_inverted_index: { ['é'.repeat(1000)]: [0] } })
    expect(multibyte?.abstractText).toBe('é'.repeat(600))
    expect(truncateChars('héllo', 2)).toBe('hé')
  })

  it('dedupe keeps the first work per (normalised title, year), and normaliseTitle lowercases and drops punctuation', () => {
    const kept = dedupe([
      titled('The  Cat, sat!', 2020),
      titled('the cat sat', 2020),
      titled('the cat sat', 2021),
    ])
    expect(kept.map((w) => [w.title, w.year])).toEqual([
      ['The  Cat, sat!', 2020],
      ['the cat sat', 2021],
    ])
    expect(normaliseTitle('The  Cat, sat!')).toBe('the cat sat')
  })
})
