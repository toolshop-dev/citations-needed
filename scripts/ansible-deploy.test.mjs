import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const ansibleDir = path.join(root, 'ansible')
const read = (file) => readFileSync(path.join(ansibleDir, file), 'utf8')
const deploy = () => read('deploy.yml')
const readme = () => readFileSync(path.join(root, 'README.md'), 'utf8')
const hasTool = (name) => spawnSync(name, ['--version'], { encoding: 'utf8' }).status === 0
const skipNoPlaybook = hasTool('ansible-playbook') ? false : 'ansible-playbook is not on PATH'
const skipNoFunctional = hasTool('ansible-playbook') && hasTool('git') ? false : 'ansible-playbook or git is not on PATH'

// Keywords Ansible accepts beside a task's module; the module is the one key left over.
const TASK_KEYWORDS = new Set(['name', 'notify', 'when', 'loop', 'loop_control', 'become', 'register', 'tags', 'vars', 'changed_when', 'ignore_errors'])

// Each task in deploy.yml as { name, module, text }, in playbook order.
function tasks(text = deploy()) {
  return text
    .split(/^    - name: /m)
    .slice(1)
    .map((raw) => {
      const text = raw.split('\n').filter((line) => !/^\s*#/.test(line)).join('\n')
      const keys = [...text.matchAll(/^ {6}([A-Za-z_][\w.]*):/gm)].map((m) => m[1]).filter((k) => !TASK_KEYWORDS.has(k))
      return { name: text.split('\n')[0].trim(), module: keys[0], text }
    })
}

function findTask(module, predicate = () => true) {
  const found = tasks().filter((t) => t.module === module && predicate(t.text))
  assert.ok(found.length > 0, `no ${module} task matches`)
  return found[0]
}

// The list items under a key within one task's text, in order, with quotes stripped.
function argvOf(text) {
  const start = text.indexOf('argv:')
  assert.notEqual(start, -1, 'task needs an argv list')
  const items = []
  for (const line of text.slice(start).split('\n').slice(1)) {
    const item = /^\s+-\s+"?([^"\s]+)"?\s*$/.exec(line)
    if (!item) break
    items.push(item[1])
  }
  return items
}

test('deploy.yml is its own playbook: site.yml does not reference it, and it does not pull in site.yml or the host baseline', () => {
  assert.doesNotMatch(read('site.yml'), /deploy\.yml/)
  const text = deploy()
  assert.doesNotMatch(text, /import_playbook|include_playbook/)
  assert.doesNotMatch(text, /ansible\.builtin\.(user|group|systemd)\b|community\.general\.ufw|ansible\.posix\.authorized_key/)
})

test('deploy.yml play: all hosts, no fact gathering, and no play-level become so the checkout is not root-owned', () => {
  const text = deploy()
  assert.match(text, /^- name: .+$/m)
  assert.match(text, /^ {2}hosts: all\s*$/m)
  assert.match(text, /^ {2}gather_facts: false\s*$/m)
  assert.doesNotMatch(text, /^ {2}become:/m)
})

test('deploy.yml: the stat and assert on the env file are the first two tasks, before any git, apt, file or command task', () => {
  const list = tasks()
  assert.equal(list[0].module, 'ansible.builtin.stat')
  assert.equal(list[1].module, 'ansible.builtin.assert')
  assert.match(list[0].text, /path: "?\{\{ app_env_file \}\}"?\s*$/m)
  assert.match(list[0].text, /^ {6}register: app_env\s*$/m)
  assert.match(list[1].text, /app_env\.stat\.exists/)
  assert.match(list[1].text, /app_env\.stat\.isreg/)
})

test('the .env check fails with a message that names the env file, says to copy .env.example, and says nothing was changed', () => {
  const check = tasks()[1]
  assert.match(check.text, /fail_msg:/)
  assert.match(check.text, /\{\{ app_env_file \}\}/)
  assert.match(check.text, /\.env\.example/)
  assert.match(check.text, /nothing (was|has been) changed/i)
})

test('git task clones or updates app_repo_url into app_dir at app_ref, with update on and force off', () => {
  const git = findTask('ansible.builtin.git')
  assert.match(git.text, /^ {8}repo: "?\{\{ app_repo_url \}\}"?\s*$/m)
  assert.match(git.text, /^ {8}dest: "?\{\{ app_dir \}\}"?\s*$/m)
  assert.match(git.text, /^ {8}version: "?\{\{ app_ref \}\}"?\s*$/m)
  assert.match(git.text, /^ {8}update: true\s*$/m)
  assert.match(git.text, /^ {8}force: false\s*$/m)
})

test('the .env link is a symlink from app_env_file to app_dir/.env, made after the check and with force off', () => {
  const list = tasks()
  const link = list.find((t) => t.module === 'ansible.builtin.file')
  assert.match(link.text, /^ {8}src: "?\{\{ app_env_file \}\}"?\s*$/m)
  assert.match(link.text, /^ {8}dest: "?\{\{ app_dir \}\}\/\.env"?\s*$/m)
  assert.match(link.text, /^ {8}state: link\s*$/m)
  assert.match(link.text, /^ {8}force: false\s*$/m)
  const check = list.findIndex((t) => t.module === 'ansible.builtin.assert')
  assert.ok(check !== -1 && list.indexOf(link) > check, 'the link must come after the check')
})

test('the stack starts with docker compose -f compose.yaml -f compose.prod.yaml up -d --build, run in app_dir without a shell', () => {
  const up = findTask('ansible.builtin.command', (text) => /argv:/.test(text) && /\bup\b/.test(text))
  assert.deepEqual(argvOf(up.text), ['docker', 'compose', '-f', 'compose.yaml', '-f', 'compose.prod.yaml', 'up', '-d', '--build'])
  assert.match(up.text, /^ {8}chdir: "?\{\{ app_dir \}\}"?\s*$/m)
  assert.match(up.text, /^ {6}register: up\s*$/m)
  assert.match(up.text, /^ {6}changed_when: /m)
  assert.match(up.text, /migrate/)
  assert.match(up.text, /Created\|Recreated\|Started|Created|Recreated|Started/)
  assert.doesNotMatch(deploy(), /ansible\.builtin\.shell|^ {6}shell:/m)
})

test('after the stack starts, ps lists running services and an assert checks db, app, caddy and backup', () => {
  const list = tasks()
  const ps = findTask('ansible.builtin.command', (text) => /argv:/.test(text) && /\bps\b/.test(text))
  assert.deepEqual(argvOf(ps.text), ['docker', 'compose', '-f', 'compose.yaml', '-f', 'compose.prod.yaml', 'ps', '--status', 'running', '--services'])
  assert.match(ps.text, /^ {6}changed_when: false\s*$/m)
  assert.match(ps.text, /^ {6}register: running\s*$/m)
  const check = list.find((t) => t.module === 'ansible.builtin.assert' && /running\.stdout_lines/.test(t.text))
  assert.ok(check, 'an assert on running.stdout_lines is needed')
  assert.ok(list.indexOf(check) > list.findIndex((t) => t.module === 'ansible.builtin.command' && /running/.test(t.text)), 'the check comes after ps')
  const items = [...check.text.matchAll(/^ {8}- "?([\w-]+)"?\s*$/gm)].map((m) => m[1])
  assert.deepEqual(items.sort(), ['app', 'backup', 'caddy', 'db'])
  assert.match(check.text, /fail_msg:/)
  assert.match(check.text, /\{\{ item \}\}/)
})

test('every inventory host sets app_ref', () => {
  const inventory = read('inventory/hosts.yml')
  const hosts = inventory.match(/^ {8}[\w.-]+:\s*$/gm) ?? []
  assert.equal(hosts.length, 2, 'inventory should have two hosts')
  const parts = inventory.split(/^ {8}([\w.-]+):\s*$/m)
  for (let i = 1; i < parts.length; i += 2) {
    assert.match(parts[i + 1], /^ {10}app_ref: main\s*$/m, `${parts[i]} needs app_ref`)
  }
  assert.match(inventory, /tag or commit/)
})

test('group_vars sets app_repo_url, app_dir and app_env_file', () => {
  const vars = read('group_vars/all.yml')
  assert.match(vars, /^app_repo_url: https:\/\/github\.com\/toolshop-dev\/citations-needed\.git\s*$/m)
  assert.match(vars, /^app_dir: \/home\/deploy\/citations-needed\s*$/m)
  assert.match(vars, /^app_env_file: \/home\/deploy\/citations-needed\.env\s*$/m)
})

test('README has Deploying with Ansible under Deploying to Scaleway, with the commands, the env path, the refusal, app_ref and the second-run result', () => {
  const text = readme()
  const start = text.indexOf('## Deploying to Scaleway')
  assert.notEqual(start, -1)
  const sub = text.indexOf('### Deploying with Ansible', start)
  assert.notEqual(sub, -1, 'missing the Deploying with Ansible subsection')
  const next = text.indexOf('\n## ', start + 1)
  const section = text.slice(sub, next === -1 ? undefined : next)
  assert.match(section, /cd ansible/)
  assert.match(section, /ansible-playbook -i inventory\/hosts\.yml deploy\.yml --limit staging/)
  assert.match(section, /ansible-playbook -i inventory\/hosts\.yml deploy\.yml --limit production/)
  assert.match(section, /\/home\/deploy\/citations-needed\.env/)
  assert.match(section, /refuses/)
  assert.match(section, /app_ref/)
  assert.match(section, /changed=0/)
})

test('ansible-playbook --syntax-check passes on deploy.yml', { skip: skipNoPlaybook }, () => {
  const result = spawnSync('ansible-playbook', ['-i', 'inventory/hosts.yml', 'deploy.yml', '--syntax-check'], {
    cwd: ansibleDir,
    encoding: 'utf8',
    env: { ...process.env, ANSIBLE_CONFIG: path.join(ansibleDir, 'ansible.cfg') },
  })
  assert.equal(result.status, 0, result.stdout + result.stderr)
})

// Functional runs: deploy.yml against localhost, with a fake docker and a local git repo as the remote.

// Fake docker: logs its argv; prints FAKE_PS for ps; writes FAKE_UP to stderr for up.
const FAKE_DOCKER = `#!/bin/sh
echo "$*" >> "$FAKE_LOG"
case " $* " in
  *" ps "*) printf '%s\\n' "$FAKE_PS" ;;
  *" up "*) printf '%s\\n' "$FAKE_UP" >&2 ;;
esac
exit 0
`

const DEFAULT_PS = 'db\napp\ncaddy\nbackup'
const DEFAULT_UP = ' Container citations-needed-app-1  Running'

// A temp world: a source repo, a fake docker on PATH, an env file, an app dir and an inventory. Removed after fn.
function withFixture(fn) {
  const dir = mkdtempSync(path.join(tmpdir(), 'ansible-deploy-test-'))
  try {
    const repo = path.join(dir, 'source')
    const bin = path.join(dir, 'bin')
    const home = path.join(dir, 'ansible-home')
    mkdirSync(repo)
    mkdirSync(bin)
    mkdirSync(home)
    const git = (...args) => {
      const r = spawnSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args], { cwd: repo, encoding: 'utf8' })
      assert.equal(r.status, 0, r.stderr)
    }
    git('init', '-q', '-b', 'main')
    writeFileSync(path.join(repo, 'compose.yaml'), 'services: {}\n')
    git('add', 'compose.yaml')
    git('commit', '-q', '-m', 'init')
    const docker = path.join(bin, 'docker')
    writeFileSync(docker, FAKE_DOCKER)
    chmodSync(docker, 0o755)
    const inventory = path.join(dir, 'inventory.ini')
    writeFileSync(inventory, 'localhost ansible_connection=local\n')
    const envFile = path.join(dir, 'citations-needed.env')
    const appDir = path.join(dir, 'citations-needed')
    return fn({ dir, repo, bin, home, inventory, envFile, appDir, log: path.join(dir, 'docker.log') })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function runDeploy(f, { ps = DEFAULT_PS, up = DEFAULT_UP } = {}) {
  const result = spawnSync('ansible-playbook', [
    '-i', f.inventory,
    '--skip-tags', 'packages',
    '-e', JSON.stringify({
      app_repo_url: `file://${f.repo}`,
      app_dir: f.appDir,
      app_env_file: f.envFile,
      app_ref: 'main',
    }),
    path.join(ansibleDir, 'deploy.yml'),
  ], {
    cwd: ansibleDir,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${f.bin}${path.delimiter}${process.env.PATH}`,
      ANSIBLE_CONFIG: path.join(ansibleDir, 'ansible.cfg'),
      ANSIBLE_NOCOLOR: '1',
      ANSIBLE_HOME: f.home,
      ANSIBLE_LOCAL_TEMP: path.join(f.home, 'local-tmp'),
      ANSIBLE_REMOTE_TEMP: path.join(f.home, 'remote-tmp'),
      FAKE_LOG: f.log,
      FAKE_PS: ps,
      FAKE_UP: up,
    },
  })
  const output = result.stdout + result.stderr
  const recap = /ok=\d+\s+changed=(\d+)\s+unreachable=\d+\s+failed=(\d+)/.exec(output)
  return {
    status: result.status,
    output,
    changed: recap ? Number(recap[1]) : null,
    failed: recap ? Number(recap[2]) : null,
    dockerLog: existsSync(f.log) ? readFileSync(f.log, 'utf8') : '',
  }
}

test('missing env file: the run fails, names the env path, creates no checkout and runs no docker', { skip: skipNoFunctional }, () => {
  withFixture((f) => {
    const r = runDeploy(f)
    assert.notEqual(r.status, 0, r.output)
    assert.ok(r.output.includes(f.envFile), r.output)
    assert.equal(existsSync(f.appDir), false, 'the checkout must not be created')
    assert.equal(r.dockerLog, '')
  })
})

test('env file present, first run: exits 0, clones the repo, links .env to the env file, and runs compose up -d --build', { skip: skipNoFunctional }, () => {
  withFixture((f) => {
    writeFileSync(f.envFile, 'POSTGRES_PASSWORD=zz-test\n')
    const r = runDeploy(f)
    assert.equal(r.status, 0, r.output)
    assert.equal(r.failed, 0)
    assert.ok(existsSync(path.join(f.appDir, 'compose.yaml')), 'the checkout should hold the repo')
    assert.ok(lstatSync(path.join(f.appDir, '.env')).isSymbolicLink(), '.env should be a symlink')
    assert.equal(readlinkSync(path.join(f.appDir, '.env')), f.envFile)
    assert.match(r.dockerLog, /compose -f compose\.yaml -f compose\.prod\.yaml up -d --build/)
    assert.match(r.dockerLog, /compose -f compose\.yaml -f compose\.prod\.yaml ps --status running --services/)
  })
})

test('second run with the same ref and default compose output: changed=0, failed=0', { skip: skipNoFunctional }, () => {
  withFixture((f) => {
    writeFileSync(f.envFile, 'POSTGRES_PASSWORD=zz-test\n')
    assert.equal(runDeploy(f).status, 0)
    const r = runDeploy(f)
    assert.equal(r.status, 0, r.output)
    assert.equal(r.failed, 0)
    assert.equal(r.changed, 0, r.output)
  })
})

test('second run where compose recreates a container: reports changed', { skip: skipNoFunctional }, () => {
  withFixture((f) => {
    writeFileSync(f.envFile, 'POSTGRES_PASSWORD=zz-test\n')
    assert.equal(runDeploy(f).status, 0)
    const r = runDeploy(f, { up: ' Container citations-needed-app-1  Recreated' })
    assert.equal(r.status, 0, r.output)
    assert.ok(r.changed >= 1, r.output)
  })
})

test('second run where only the migrate one-shot shows Started: changed=0', { skip: skipNoFunctional }, () => {
  withFixture((f) => {
    writeFileSync(f.envFile, 'POSTGRES_PASSWORD=zz-test\n')
    assert.equal(runDeploy(f).status, 0)
    const r = runDeploy(f, { up: ' Container citations-needed-migrate-1  Started\n Container citations-needed-app-1  Running' })
    assert.equal(r.status, 0, r.output)
    assert.equal(r.changed, 0, r.output)
  })
})

test('a run where ps does not list backup fails and names backup', { skip: skipNoFunctional }, () => {
  withFixture((f) => {
    writeFileSync(f.envFile, 'POSTGRES_PASSWORD=zz-test\n')
    const r = runDeploy(f, { ps: 'db\napp\ncaddy' })
    assert.notEqual(r.status, 0, r.output)
    assert.match(r.output, /backup is not running/)
  })
})
