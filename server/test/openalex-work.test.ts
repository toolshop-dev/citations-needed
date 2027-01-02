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
  return { title, type: null, year, authors: [], venue: null, citations: 0, doi: null, openalexId: '', isOa: false, abstractText: null }
}

describe('OpenAlex work parsing', () => {
  it('parseWork reads the fields of the fixture, stripping the DOI and OpenAlex prefixes', () => {
    const work = parseWork(fixture)
    expect(work).toEqual({
      title: 'Example Study of Sample Things',
      type: 'article',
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

    expect(parseWork({ id: 'https://openalex.org/W2' })).toBeUndefined()
  })

  it('a blank or non-text type is no type', () => {
    expect(parseWork({ title: 'T', type: '  ' })?.type).toBeNull()
    expect(parseWork({ title: 'T', type: 3 })?.type).toBeNull()
  })

  it('workTypeLabel gives the pen label for an article, and capitalised words for other types', () => {
    expect(workTypeLabel('article')).toBe('Journal article')
    expect(workTypeLabel('book-chapter')).toBe('Book chapter')
    expect(workTypeLabel('review')).toBe('Review article')
    // A type this list does not name still reads as words, not as an OpenAlex slug.
    expect(workTypeLabel('peer-review')).toBe('Peer review')
    expect(workTypeLabel('other')).toBe('Other')
    // Not an own property of the label table, so it is not a label.
    expect(workTypeLabel('constructor')).toBe('Constructor')
  })

  it('workTypeLabel gives an empty string for no type, so the pipeline and its prompts show none', () => {
    expect(workTypeLabel(null)).toBe('')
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
