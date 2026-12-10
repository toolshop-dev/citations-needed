import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')

test('README has the Reading the logs section, with the request ID lookup and the four levels', () => {
  const readme = readFileSync(path.join(root, 'README.md'), 'utf8')
  const start = readme.indexOf('## Reading the logs')
  assert.notEqual(start, -1, 'missing heading')
  const next = readme.indexOf('\n## ', start + 1)
  const section = readme.slice(start, next === -1 ? undefined : next)
  assert.match(section, /X-Request-Id/)
  assert.match(section, /requestId/)
  for (const level of ['debug', 'info', 'warn', 'error']) {
    assert.match(section, new RegExp(`\`${level}\``), `missing level ${level}`)
  }
  assert.match(section, /JSON/)
})
