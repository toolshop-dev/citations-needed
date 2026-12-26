import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const script = path.join(root, 'scripts/deploy-wrapper.sh')
const TAG_41 = 'abcdef0123456789abcdef0123456789abcdef01a'
const DIGEST = 'sha256:' + '0123456789abcdef'.repeat(4)

const git = (cwd, ...args) =>
  execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: 'pipe',
  }).trim()

// A bare origin and a clone of it. main holds the ansible files, and the given tags point at main's commit.
// A branch named side-branch holds one commit that is not on main. Returns the refs and a cleanup function.
function makeFixture({ tags = [] } = {}) {
  const base = mkdtempSync(path.join(tmpdir(), 'deploy-wrapper-'))
  const origin = path.join(base, 'origin.git')
  const work = path.join(base, 'work')
  const clone = path.join(base, 'repo')
  git(base, 'init', '--bare', '-q', '-b', 'main', origin)
  git(base, 'init', '-q', '-b', 'main', work)
  mkdirSync(path.join(work, 'ansible', 'group_vars'), { recursive: true })
  writeFileSync(path.join(work, 'ansible', 'deploy.yml'), '---\n')
  writeFileSync(path.join(work, 'ansible', 'group_vars', 'all.yml'), 'app_dir: /home/deploy/citations-needed\n')
  writeFileSync(path.join(work, 'ansible', 'ansible.cfg'), '[defaults]\n')
  git(work, 'add', '.')
  git(work, 'commit', '-q', '-m', 'main')
  const sha = git(work, 'rev-parse', 'HEAD')
  for (const tag of tags) git(work, 'tag', tag)
  git(work, 'checkout', '-q', '-b', 'side-branch')
  writeFileSync(path.join(work, 'side.txt'), 'side\n')
  git(work, 'add', '.')
  git(work, 'commit', '-q', '-m', 'side')
  const sideSha = git(work, 'rev-parse', 'HEAD')
  git(work, 'checkout', '-q', 'main')
  git(work, 'remote', 'add', 'origin', origin)
  git(work, 'push', '-q', 'origin', 'main', 'side-branch', '--tags')
  git(base, 'clone', '-q', origin, clone)
  return {
    origin,
    ansibleDir: path.join(clone, 'ansible'),
    sha,
    sideSha,
    cleanup: () => rmSync(base, { recursive: true, force: true }),
  }
}

function withFixture(opts, fn) {
  const fx = makeFixture(opts)
  try {
    return fn(fx)
  } finally {
    fx.cleanup()
  }
}

// Run the wrapper with a fake ansible-playbook first on PATH. The fake appends each call's argv to a log,
// one argument per line, with a "---" line after each call, writes its ANSIBLE_CONFIG to a second log,
// and exits with FAKE_EXIT (default 0).
// Returns the exit status, stderr, the logged calls, the logged ANSIBLE_CONFIG, and the fixture's ansible dir.
function run(fx, args = [], env = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'deploy-wrapper-run-'))
  const bin = path.join(dir, 'bin')
  mkdirSync(bin)
  const log = path.join(dir, 'argv.log')
  const envLog = path.join(dir, 'ansible-config.log')
  const fake = path.join(bin, 'ansible-playbook')
  writeFileSync(
    fake,
    '#!/bin/sh\nfor a in "$@"; do printf \'%s\\n\' "$a" >> "$FAKE_LOG"; done\nprintf -- \'---\\n\' >> "$FAKE_LOG"\nprintf \'%s\\n\' "$ANSIBLE_CONFIG" > "$FAKE_ENV_LOG"\nexit "${FAKE_EXIT:-0}"\n',
  )
  chmodSync(fake, 0o755)
  const base = {
    ...process.env,
    PATH: `${bin}${path.delimiter}${process.env.PATH}`,
    FAKE_LOG: log,
    FAKE_ENV_LOG: envLog,
    DEPLOY_PLAYBOOK: path.join(fx.ansibleDir, 'deploy.yml'),
  }
  delete base.SSH_ORIGINAL_COMMAND
  delete base.ANSIBLE_CONFIG
  const result = spawnSync(script, args, { encoding: 'utf8', env: { ...base, ...env } })
  const calls = existsSync(log)
    ? readFileSync(log, 'utf8').split('---\n').filter(Boolean).map((call) => call.split('\n').filter(Boolean))
    : []
  const ansibleConfig = existsSync(envLog) ? readFileSync(envLog, 'utf8').trim() : null
  rmSync(dir, { recursive: true, force: true })
  return { status: result.status, stderr: result.stderr, calls, ansibleConfig, ansibleDir: fx.ansibleDir }
}

// The argv the wrapper must pass to ansible-playbook for a ref, given the fixture's ansible dir.
const expectedArgv = (ansibleDir, ref, digest = DIGEST) => [
  '-i',
  'localhost,',
  '-c',
  'local',
  '-e',
  `@${ansibleDir}/group_vars/all.yml`,
  '-e',
  `app_ref=${ref}`,
  '-e',
  `app_digest=${digest}`,
  path.join(ansibleDir, 'deploy.yml'),
]

test('the wrapper exists and is executable', () => {
  assert.ok(existsSync(script), 'scripts/deploy-wrapper.sh is missing')
  assert.notEqual(statSync(script).mode & 0o111, 0, 'the wrapper needs an execute bit')
})

test('no ref is rejected with usage and exit 2, and nothing runs', () => {
  withFixture({}, (fx) => {
    const r = run(fx, [])
    assert.equal(r.status, 2)
    assert.match(r.stderr, /usage/)
    assert.deepEqual(r.calls, [])
  })
})

test('two arguments are rejected with exit 2, and nothing runs', () => {
  withFixture({ tags: ['production'] }, (fx) => {
    const r = run(fx, [fx.sha, 'production'])
    assert.equal(r.status, 2)
    assert.deepEqual(r.calls, [])
  })
})

test('an argument with a leading dash is rejected with exit 2, and nothing runs', () => {
  withFixture({}, (fx) => {
    const r = run(fx, ['-x', DIGEST])
    assert.equal(r.status, 2)
    assert.deepEqual(r.calls, [])
  })
})

test('a shell-metacharacter tag is rejected before anything runs', () => {
  withFixture({}, (fx) => {
    const r = run(fx, ['prod;id', DIGEST])
    assert.equal(r.status, 2)
    assert.deepEqual(r.calls, [])
  })
})

test('a tag containing two dots in a row is rejected', () => {
  withFixture({}, (fx) => {
    const r = run(fx, ['v1..2', DIGEST])
    assert.equal(r.status, 2)
    assert.deepEqual(r.calls, [])
  })
})

test('a 40-hex commit SHA on origin/main runs ansible-playbook with a host list, the group vars file and app_ref', () => {
  withFixture({}, (fx) => {
    const r = run(fx, [fx.sha, DIGEST])
    assert.equal(r.status, 0, r.stderr)
    assert.deepEqual(r.calls, [expectedArgv(r.ansibleDir, fx.sha)])
  })
})

test('the wrapper exports ANSIBLE_CONFIG as the playbook directory ansible.cfg', () => {
  withFixture({}, (fx) => {
    const r = run(fx, [fx.sha, DIGEST])
    assert.equal(r.status, 0, r.stderr)
    assert.equal(r.ansibleConfig, path.join(r.ansibleDir, 'ansible.cfg'))
  })
})

test('a tag that exists is accepted and passed as app_ref', () => {
  withFixture({ tags: ['production'] }, (fx) => {
    const r = run(fx, ['production', DIGEST])
    assert.equal(r.status, 0, r.stderr)
    assert.deepEqual(r.calls, [expectedArgv(r.ansibleDir, 'production')])
  })
})

test('SSH_ORIGINAL_COMMAND supplies the ref when no argument is given', () => {
  withFixture({ tags: ['production'] }, (fx) => {
    const r = run(fx, [], { SSH_ORIGINAL_COMMAND: `production ${DIGEST}` })
    assert.equal(r.status, 0, r.stderr)
    assert.deepEqual(r.calls, [expectedArgv(r.ansibleDir, 'production')])
  })
})

test('SSH_ORIGINAL_COMMAND with two tokens is rejected with exit 2, and nothing runs', () => {
  withFixture({ tags: ['production'] }, (fx) => {
    const r = run(fx, [], { SSH_ORIGINAL_COMMAND: 'production extra' })
    assert.equal(r.status, 2)
    assert.deepEqual(r.calls, [])
  })
})

test('the exit status of ansible-playbook is propagated', () => {
  withFixture({}, (fx) => {
    const r = run(fx, [fx.sha, DIGEST], { FAKE_EXIT: '7' })
    assert.equal(r.status, 7)
    assert.equal(r.calls.length, 1)
  })
})

test('an uppercase 40-hex string is refused with exit 2, and nothing runs', () => {
  withFixture({}, (fx) => {
    const r = run(fx, [fx.sha.toUpperCase(), DIGEST])
    assert.equal(r.status, 2)
    assert.deepEqual(r.calls, [])
  })
})

test('a trailing newline in SSH_ORIGINAL_COMMAND is refused with exit 2, and nothing runs', () => {
  withFixture({ tags: ['v1'] }, (fx) => {
    const r = run(fx, [], { SSH_ORIGINAL_COMMAND: 'v1\n' })
    assert.equal(r.status, 2)
    assert.deepEqual(r.calls, [])
  })
})

test('a trailing space in the argument is refused with exit 2, and nothing runs', () => {
  withFixture({ tags: ['v1'] }, (fx) => {
    const r = run(fx, ['v1 ', DIGEST])
    assert.equal(r.status, 2)
    assert.deepEqual(r.calls, [])
  })
})

test('the token count does not change with the environment IFS', () => {
  withFixture({ tags: ['production'] }, (fx) => {
    const r = run(fx, [], { SSH_ORIGINAL_COMMAND: `production ${DIGEST}`, IFS: 'x' })
    assert.equal(r.status, 0, r.stderr)
    assert.deepEqual(r.calls, [expectedArgv(r.ansibleDir, 'production')])
  })
})

test('an 18-character hex tag that exists is accepted', () => {
  const tag = '0123456789abcdef01'
  withFixture({ tags: [tag] }, (fx) => {
    const r = run(fx, [tag, DIGEST])
    assert.equal(r.status, 0, r.stderr)
    assert.deepEqual(r.calls, [expectedArgv(r.ansibleDir, tag)])
  })
})

test('a 39-character hex tag that exists is accepted', () => {
  const tag = 'abcdef0123456789abcdef0123456789abcdef0'
  assert.equal(tag.length, 39)
  withFixture({ tags: [tag] }, (fx) => {
    const r = run(fx, [tag, DIGEST])
    assert.equal(r.status, 0, r.stderr)
    assert.deepEqual(r.calls, [expectedArgv(r.ansibleDir, tag)])
  })
})

test('a 41-character hex tag that exists is accepted', () => {
  assert.equal(TAG_41.length, 41)
  withFixture({ tags: [TAG_41] }, (fx) => {
    const r = run(fx, [TAG_41, DIGEST])
    assert.equal(r.status, 0, r.stderr)
    assert.deepEqual(r.calls, [expectedArgv(r.ansibleDir, TAG_41)])
  })
})

test('a 101-character tag is refused with exit 2, and nothing runs', () => {
  withFixture({}, (fx) => {
    const r = run(fx, [`v${'1'.repeat(100)}`, DIGEST])
    assert.equal(r.status, 2)
    assert.deepEqual(r.calls, [])
  })
})

test('a tag starting with a dot is refused inside SSH_ORIGINAL_COMMAND, and nothing runs', () => {
  withFixture({}, (fx) => {
    const r = run(fx, [], { SSH_ORIGINAL_COMMAND: `.prod ${DIGEST}` })
    assert.equal(r.status, 2)
    assert.deepEqual(r.calls, [])
  })
})

test('a branch name is refused, because it is not a tag, and nothing runs', () => {
  withFixture({}, (fx) => {
    const r = run(fx, ['side-branch', DIGEST])
    assert.equal(r.status, 2)
    assert.match(r.stderr, /no tag named side-branch/)
    assert.deepEqual(r.calls, [])
  })
})

test('a commit SHA that is not on origin/main is refused, and nothing runs', () => {
  withFixture({}, (fx) => {
    const r = run(fx, [fx.sideSha, DIGEST])
    assert.equal(r.status, 2)
    assert.match(r.stderr, /is not on origin\/main/)
    assert.deepEqual(r.calls, [])
  })
})

test('a tag that does not exist in the repository is refused, and nothing runs', () => {
  withFixture({}, (fx) => {
    const r = run(fx, ['production', DIGEST])
    assert.equal(r.status, 2)
    assert.deepEqual(r.calls, [])
  })
})

test('a failed fetch refuses the ref, and nothing runs', () => {
  withFixture({ tags: ['production'] }, (fx) => {
    rmSync(fx.origin, { recursive: true, force: true })
    const r = run(fx, ['production', DIGEST])
    assert.equal(r.status, 2)
    assert.match(r.stderr, /could not fetch the repository/)
    assert.deepEqual(r.calls, [])
  })
})

test('a missing ansible-playbook exits non-zero with one clear message', () => {
  withFixture({}, (fx) => {
    const r = run(fx, [fx.sha, DIGEST], { PATH: '/nonexistent-bin:/usr/bin:/bin' })
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /ansible-playbook is not on PATH/)
    assert.ok(r.stderr.trim().split('\n').length <= 2, `too much stderr:\n${r.stderr}`)
  })
})
