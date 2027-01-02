// Makes this worktree's .env when the worktree has none. Tilt runs it with --create on every load of a worktree (see the
// Tiltfile), before the Tiltfile reads .env. When .env exists, it changes nothing: it never overwrites or edits one.
//
// The new .env holds two generated secrets, POSTGRES_PASSWORD and WORKOS_COOKIE_PASSWORD, and the values of the keys in
// COPIED_KEYS from the main checkout's .env. Only those keys are copied, so no other value from the main .env reaches a
// worktree: not the model, backup, Scaleway, production or image keys, and not APP_IMAGE. An optional key that is absent
// or empty in the main .env is left out. WORKOS_API_KEY is copied only when it is a test key (sk_test_), read the way
// Compose reads it (testKeyValue); otherwise nothing is written.
//
// Nothing here prints a value. Messages name keys and files only. The copied and generated values are written to the new
// file and to nowhere else.
//
// Usage, from the worktree root: node scripts/worktree-env.mjs --create
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { chmodSync, existsSync, linkSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

// The keys a worktree's .env takes from the main checkout's .env. Nothing else is copied.
export const COPIED_KEYS = ['WORKOS_CLIENT_ID', 'WORKOS_API_KEY', 'SEED_WORKOS_USER_ID', 'OPENALEX_API_KEY', 'OPENALEX_MAILTO']
// Of those, the two the stack cannot run without. Their absence stops the run.
export const REQUIRED_FROM_MAIN = ['WORKOS_CLIENT_ID', 'WORKOS_API_KEY']
// Generated here, never copied. Hex digits are letters and digits, which the Tiltfile's POSTGRES_PASSWORD rule allows.
const POSTGRES_PASSWORD_BYTES = 24 // 48 hex digits
const WORKOS_COOKIE_PASSWORD_BYTES = 32 // 64 hex digits, over the 32-character minimum

// A failure the user can act on. The message names keys and files only, so it is safe to show.
export class WorktreeEnvError extends Error {}

// Reads a .env the way the Tiltfile does. Returns a Map from each key to the text after its first =, untrimmed, so that
// a quoted value or an inline comment is read the same way later. The last line for a key wins, as Compose does. Comment
// lines and lines without an = are skipped.
export function parseEnv(text) {
  const values = new Map()
  for (const line of text.split(/\r?\n/)) {
    const stripped = line.trim()
    if (stripped === '' || stripped.startsWith('#') || !stripped.includes('=')) continue
    const cut = stripped.indexOf('=')
    const key = stripped.slice(0, cut).trim().replace(/^export[ \t]+/, '').trim()
    values.set(key, stripped.slice(cut + 1))
  }
  return values
}

// The value Compose reads from the text after a key's =, as the Tiltfile reads it: a quoted value is what is inside its
// quotes, and an unquoted value loses an inline comment that starts after a space. An empty result counts as missing.
export function envValue(raw) {
  const value = raw.trim()
  if (value !== '' && (value[0] === '"' || value[0] === "'")) {
    const end = value.indexOf(value[0], 1)
    if (end > 0) return value.slice(1, end)
  }
  if ((raw[0] === ' ' || raw[0] === '\t') && value.startsWith('#')) return ''
  const cut = value.indexOf(' #')
  return (cut >= 0 ? value.slice(0, cut) : value).trim()
}

// A WorkOS key a worktree may take must be a test key. Only test keys are copied, so a production key cannot reach a worktree.
export const TEST_KEY_PATTERN = /^sk_test_[A-Za-z0-9_-]+$/
const PLAIN_VALUE_PATTERN = /^[A-Za-z0-9_-]+$/

// The key's value as Compose reads it, or null when that reading is not certain. A quoted value is what is inside its first
// closing quote, and anything after the quote is ignored, as Compose ignores it. An unquoted value loses an inline comment
// that starts after a space. The value must then be only letters, digits, _ and -. A $ is interpolated, a backslash or a
// quote is an escape, and a space makes Compose read more than one word, so none of those is read with certainty here, and
// such a value is refused. An unclosed quote is refused too.
export function testKeyValue(raw) {
  if (raw === undefined) return null
  const value = raw.trim()
  let key
  if (value[0] === '"' || value[0] === "'") {
    const close = value.indexOf(value[0], 1)
    if (close < 0) return null
    key = value.slice(1, close)
  } else {
    const cut = value.indexOf(' #')
    key = (cut >= 0 ? value.slice(0, cut) : value).trim()
  }
  return PLAIN_VALUE_PATTERN.test(key) && TEST_KEY_PATTERN.test(key) ? key : null
}

// The compose project name for a directory, as db-reset.sh and Compose make it: lowercase, only [a-z0-9_-] kept, and no
// leading _ or -. Its pgdata volume is labelled with this name.
export function composeProjectName(dirName) {
  return dirName.toLowerCase().replace(/[^a-z0-9_-]/g, '').replace(/^[_-]+/, '')
}

// The two generated values, for a new .env.
export function generateSecrets() {
  return {
    POSTGRES_PASSWORD: randomBytes(POSTGRES_PASSWORD_BYTES).toString('hex'),
    WORKOS_COOKIE_PASSWORD: randomBytes(WORKOS_COOKIE_PASSWORD_BYTES).toString('hex'),
  }
}

// The text of a new .env: a header, the generated values, then the copied lines as the main checkout wrote them.
export function envFileText(generated, copied) {
  const lines = [
    "# Made by npm run up for this worktree, from the main checkout's .env and two generated passwords. Git-ignored: do not commit it.",
    ...Object.entries(generated).map(([key, value]) => `${key}=${value}`),
    ...copied.map(([key, raw]) => `${key}=${raw}`),
  ]
  return `${lines.join('\n')}\n`
}

// Runs git in dir and returns the git dir and the common dir, as the Tiltfile compares them: a worktree's two differ, and
// the main checkout's are the same text.
function gitDirs(dir) {
  const git = (args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' })
  const gitDir = git(['rev-parse', '--git-dir'])
  const commonDir = git(['rev-parse', '--git-common-dir'])
  if (gitDir.status !== 0 || commonDir.status !== 0) {
    throw new WorktreeEnvError('scripts/worktree-env.mjs needs a git worktree. Run it from the worktree root.')
  }
  return { gitDir: gitDir.stdout.trim(), commonDir: commonDir.stdout.trim() }
}

// The main checkout's root: the parent of the common .git directory, which every worktree shares.
function mainCheckoutRoot(dir, commonDir) {
  const common = path.resolve(dir, commonDir)
  if (path.basename(common) !== '.git') {
    throw new WorktreeEnvError("The main checkout's git directory is not a .git directory, so its .env cannot be found. Nothing was created.")
  }
  return path.dirname(common)
}

// The pgdata volumes this project already has. A new .env would hold a new password, which Postgres would not accept for
// a volume it made with the old one, so the run stops rather than make a .env that cannot match the data. A failed listing
// also stops the run, because an empty answer would hide the volume.
function existingPgdataVolumes(project) {
  const listed = spawnSync(
    'docker',
    ['volume', 'ls', '-q', '--filter', `label=com.docker.compose.project=${project}`, '--filter', 'label=com.docker.compose.volume=pgdata'],
    { encoding: 'utf8' },
  )
  if (listed.error || listed.status !== 0) {
    throw new WorktreeEnvError(
      "This worktree's Docker volumes could not be listed, so it cannot tell whether a new .env would match existing data. Start Docker, then run npm run up again. Nothing was created.",
    )
  }
  return listed.stdout.split('\n').map((line) => line.trim()).filter(Boolean)
}

// The working_dir label of each container that matches the filters. Compose sets the label to the directory it ran in, as
// db-reset.sh reads it. Docker prints one line per container, and a container with no label prints an empty line. A failed
// listing stops the run, because an empty list would read as "no containers".
function checkoutLabels(filters) {
  const listed = spawnSync('docker', ['ps', '-a', ...filters, '--format', '{{.Label "com.docker.compose.project.working_dir"}}'], { encoding: 'utf8' })
  if (listed.error || listed.status !== 0) {
    throw new WorktreeEnvError(
      "This worktree's containers could not be listed, so it cannot tell which checkout the database volume belongs to. Start Docker, then run npm run up again. Nothing was created or changed.",
    )
  }
  const lines = listed.stdout.split('\n')
  lines.pop() // what follows the last newline is nothing
  return lines
}

// The checkout each container of the project, and each container that mounts one of its volumes, was made from.
function ownerLabels(project, volumes) {
  return [
    ...checkoutLabels(['--filter', `label=com.docker.compose.project=${project}`]),
    ...volumes.flatMap((volume) => checkoutLabels(['--filter', `volume=${volume}`])),
  ]
}

function realPath(p) {
  try {
    return realpathSync(p)
  } catch {
    return p
  }
}

// The refusal for a volume with no .env beside it. The removal commands are left out unless every label is this worktree's.
// Containers are not removed from here: the owner of another checkout decides that.
function volumeRefusal(dir, project, volumes, labels) {
  const head = `This worktree has no .env, but its database volume ${volumes.join(', ')} exists, and a new .env's password would not match the one that volume was made with. Nothing was created or changed. To keep the data, put back the .env this worktree used.`
  const mine = new Set([dir, realPath(dir)])
  if (labels.includes('')) {
    return `${head} A container on this project or its volume has no checkout label, so the checkout that made the volume is unknown. The commands that would remove it are left out. Ask the owner before anything is removed.`
  }
  const others = [...new Set(labels.filter((label) => !mine.has(label)))]
  if (others.length > 0) {
    return `${head} Containers on this volume were made from another checkout, in ${others.join(', ')}, so the volume is not this worktree's. The commands that would remove it are left out, because they would also remove that checkout's containers and data. Ask the owner of that checkout before anything is removed.`
  }
  if (labels.length === 0) {
    return `${head} No container shows which checkout made this volume, so it cannot be told apart from another checkout's. The commands that would remove it are left out. Ask the owner before anything is removed.`
  }
  return `${head} To start clean instead, which deletes that data: stop Tilt, then run docker ps -aq --filter label=com.docker.compose.project=${project} | xargs -r docker rm -f, then docker volume rm ${volumes.join(' ')}. Neither command needs .env. Then run npm run up again.`
}

// Writes text to a temporary file beside .env and links it to .env. A link fails when .env exists, so an existing .env is
// never replaced, and a crash leaves either no .env or a whole one. Returns false when .env already existed.
function writeNewEnv(dir, envPath, text) {
  const temp = path.join(dir, `.env.new.${randomBytes(6).toString('hex')}`)
  writeFileSync(temp, text, { flag: 'wx', mode: 0o600 })
  try {
    chmodSync(temp, 0o600)
    linkSync(temp, envPath)
    return true
  } catch (error) {
    if (error.code === 'EEXIST') return false
    throw error
  } finally {
    rmSync(temp, { force: true })
  }
}

// Makes dir's .env when it has none. Returns { generated, copied }, the key names written in each group, or null when
// nothing was written because .env already exists. Throws a WorktreeEnvError when the run cannot make the file.
export function createWorktreeEnv(dir) {
  const { gitDir, commonDir } = gitDirs(dir)
  if (gitDir === commonDir) {
    throw new WorktreeEnvError("scripts/worktree-env.mjs makes .env for a worktree only. The main checkout's .env is yours to edit. Nothing was changed.")
  }
  const envPath = path.join(dir, '.env')
  if (existsSync(envPath)) return null

  const mainEnvPath = path.join(mainCheckoutRoot(dir, commonDir), '.env')
  if (!existsSync(mainEnvPath)) {
    throw new WorktreeEnvError(
      `The main checkout has no .env, so this worktree cannot take ${REQUIRED_FROM_MAIN.join(' or ')} from it. Copy .env.example to the main checkout's .env, set those keys there, then run npm run up again. Nothing was created.`,
    )
  }
  const mainValues = parseEnv(readFileSync(mainEnvPath, 'utf8'))
  const missing = REQUIRED_FROM_MAIN.filter((key) => envValue(mainValues.get(key) ?? '') === '')
  if (missing.length > 0) {
    throw new WorktreeEnvError(`The main checkout's .env does not set ${missing.join(' or ')}. Set them there, then run npm run up again. Nothing was created.`)
  }

  // Checked before anything is written, so a refusal leaves no file, not even a partial one.
  const workosKey = testKeyValue(mainValues.get('WORKOS_API_KEY'))
  if (workosKey === null) {
    throw new WorktreeEnvError(
      "WORKOS_API_KEY in the main checkout's .env is not a test key, so it was not copied. A test key starts with sk_test_ and has only letters, digits, _ and -. Only test keys are copied into worktrees, so a production key cannot reach them. Put a test-environment key in the main checkout's .env and run npm run up again, or write this worktree's .env yourself. Nothing was created.",
    )
  }

  const project = composeProjectName(path.basename(dir))
  const volumes = existingPgdataVolumes(project)
  if (volumes.length > 0) {
    // The removal commands are given only when this worktree made every container on the project and its volumes. Two
    // checkouts whose directories share a name share a project, so without this check the commands would remove the other
    // checkout's containers and data.
    throw new WorktreeEnvError(volumeRefusal(dir, project, volumes, ownerLabels(project, volumes)))
  }

  const copied = COPIED_KEYS.flatMap((key) => {
    const raw = mainValues.get(key)
    if (raw === undefined || envValue(raw) === '') return []
    // The API key is written as the value that was checked, alone. Its raw line could carry other text, such as a second
    // key after a closing quote, which Compose ignores but which would still be copied.
    return [[key, key === 'WORKOS_API_KEY' ? workosKey : raw.trim()]]
  })
  const generated = generateSecrets()
  if (!writeNewEnv(dir, envPath, envFileText(generated, copied))) return null
  return { generated: Object.keys(generated), copied: copied.map(([key]) => key) }
}

function main(argv) {
  if (argv.length !== 1 || argv[0] !== '--create') {
    process.stderr.write('usage: node scripts/worktree-env.mjs --create\n')
    process.exitCode = 2
    return
  }
  try {
    const made = createWorktreeEnv(process.cwd())
    if (made) {
      process.stdout.write(
        `Made .env for this worktree. Generated: ${made.generated.join(', ')}. Copied from the main checkout's .env: ${made.copied.join(', ')}.\n`,
      )
    }
  } catch (error) {
    process.stderr.write(error instanceof WorktreeEnvError ? `${error.message}\n` : `worktree-env.mjs: ${error.message}\n`)
    process.exitCode = 1
  }
}

// realpath on both sides: a temp dir can be a symlink (/var -> /private/var on macOS).
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main(process.argv.slice(2))
