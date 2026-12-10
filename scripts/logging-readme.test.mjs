import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')

function readingSection() {
  const readme = readFileSync(path.join(root, 'README.md'), 'utf8')
  const start = readme.indexOf('## Reading the logs')
  assert.notEqual(start, -1, 'missing heading')
  const next = readme.indexOf('\n## ', start + 1)
  return readme.slice(start, next === -1 ? undefined : next)
}

// Every .ts file under server/src, read as text, so the logger calls can be counted.
function serverSource(dir = path.join(root, 'server', 'src')) {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) return [serverSource(full)]
      return entry.name.endsWith('.ts') ? [readFileSync(full, 'utf8')] : []
    })
    .join('\n')
}

test('README has the Reading the logs section, with the request ID lookup and the four levels', () => {
  const section = readingSection()
  assert.match(section, /X-Request-Id/)
  assert.match(section, /requestId/)
  for (const level of ['debug', 'info', 'warn', 'error']) {
    assert.match(section, new RegExp(`\`${level}\``), `missing level ${level}`)
  }
  assert.match(section, /JSON/)
})

test('the warn level is described as the sign-out case, the only warn the code writes', () => {
  const warnLine = readingSection().split('\n').find((line) => line.startsWith('- `warn`'))
  assert.ok(warnLine, 'missing warn bullet')
  assert.match(warnLine, /sign-out/)
})

test('every level the README names has a logger call in server/src', () => {
  const source = serverSource()
  for (const level of ['debug', 'info', 'warn', 'error']) {
    assert.ok(new RegExp(`logger\\.${level}\\(`).test(source), `no logger.${level}( call in server/src`)
  }
})

test('the error bullet names the services by what they log: openalex and model with a message, workos with status and code', () => {
  const errorLine = readingSection().split('\n').find((line) => line.startsWith('- `error`'))
  assert.ok(errorLine, 'missing error bullet')
  assert.match(errorLine, /workos/)
  assert.match(errorLine, /status and code/)
  assert.doesNotMatch(errorLine, /workos`\) with its status and message/)
})

test('the info level counts a model call only when it was made, not a cache hit, and the sign-in code is never logged', () => {
  const section = readingSection()
  const infoLine = section.split('\n').find((line) => line.startsWith('- `info`'))
  assert.ok(infoLine, 'missing info bullet')
  assert.match(infoLine, /not each cache hit/)
  assert.doesNotMatch(infoLine, /each successful model/)
  assert.match(section, /sign-in code is never logged/)
})
