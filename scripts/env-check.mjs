// Checks that .env has every key named in .env.example. Prints key names only, never values.
// Usage: node scripts/env-check.mjs [--example FILE] [--env FILE]
// Defaults: .env.example and .env at the repo root. Exit 0 when all keys are present, 1 otherwise.
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = path.resolve(import.meta.dirname, '..')
// A key line starts with an upper-case name and an =. Comment lines start with # and never match.
// Only the text before the first = is the name, so a value containing = is fine.
const KEY_LINE = /^\s*([A-Z_][A-Z0-9_]*)=/

// Returns the key names in order, one per key line (duplicates kept).
export function parseKeys(text) {
  return text.split(/\r?\n/).flatMap((line) => {
    const match = KEY_LINE.exec(line)
    return match ? [match[1]] : []
  })
}

// Returns the distinct key names that .env.example names and the env text does not contain.
// A key present with an empty value is present.
export function missingKeys(exampleText, envText) {
  const present = new Set(parseKeys(envText))
  return [...new Set(parseKeys(exampleText))].filter((key) => !present.has(key))
}

function parseArgs(argv) {
  const options = { example: path.join(root, '.env.example'), env: path.join(root, '.env') }
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i]
    const value = argv[i + 1]
    if (!['--example', '--env'].includes(flag) || value === undefined) {
      throw new Error('Usage: node scripts/env-check.mjs [--example FILE] [--env FILE]')
    }
    options[flag.slice(2)] = path.resolve(value)
  }
  return options
}

function main(argv) {
  let options
  try {
    options = parseArgs(argv)
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 2
    return
  }
  if (!existsSync(options.example)) {
    process.stdout.write(`no .env.example at ${options.example}\n`)
    process.exitCode = 1
    return
  }
  if (!existsSync(options.env)) {
    process.stdout.write(`no .env at ${options.env}\n`)
    process.exitCode = 1
    return
  }
  const exampleText = readFileSync(options.example, 'utf8')
  const envText = readFileSync(options.env, 'utf8')
  const missing = missingKeys(exampleText, envText)
  if (missing.length === 0) {
    process.stdout.write(`.env has every key in .env.example (${new Set(parseKeys(exampleText)).size} keys)\n`)
    return
  }
  process.stdout.write(`missing from .env: ${missing.join(', ')}\n`)
  process.stdout.write('Copy the new key from .env.example into .env, keeping the value you set.\n')
  process.exitCode = 1
}

// realpath on both sides: a temp dir can be a symlink (/var -> /private/var on macOS).
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main(process.argv.slice(2))
