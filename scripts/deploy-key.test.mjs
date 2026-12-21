import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const ansibleDir = path.join(root, 'ansible')
const playbookPath = path.join(ansibleDir, 'deploy-key.yml')
const playbook = () => readFileSync(playbookPath, 'utf8')
const doc = () => readFileSync(path.join(root, 'docs/deploy-keys.md'), 'utf8')

const hasTool = (name) => spawnSync(name, ['--version'], { encoding: 'utf8' }).status === 0
const skipNoPlaybook = hasTool('ansible-playbook') ? false : 'ansible-playbook is not on PATH'
const skipNoLint = hasTool('ansible-lint') ? false : 'ansible-lint is not on PATH'

// The task blocks of the playbook, as { name, text } with comment lines removed from each text.
function tasks() {
  return playbook()
    .split(/^ {4}- name: /m)
    .slice(1)
    .map((raw) => {
      const text = raw.split('\n').filter((line) => !/^\s*#/.test(line)).join('\n')
      return { name: text.split('\n')[0].trim(), text, raw }
    })
}

// The first task whose body uses the given module, by its fully qualified name.
function taskUsing(module, predicate = () => true) {
  const found = tasks().filter((task) => new RegExp(`^ {6}${module.replace(/\./g, '\\.')}:`, 'm').test(task.text) && predicate(task))
  assert.ok(found.length > 0, `no task uses ${module}`)
  return found[0]
}

test('ansible/deploy-key.yml exists and is a play with hosts: all', () => {
  assert.ok(existsSync(playbookPath), 'ansible/deploy-key.yml is missing')
  assert.match(playbook(), /^- name: /m)
  assert.match(playbook(), /^ {2}hosts: all\s*$/m)
  assert.match(playbook(), /^ {2}gather_facts: false\s*$/m)
  assert.match(playbook(), /^ {2}become: true\s*$/m)
})

test('the playbook asserts that deploy_key_public_key is defined and starts with ssh- or ecdsa-, before any change', () => {
  const assertTask = taskUsing('ansible.builtin.assert')
  assert.match(assertTask.text, /deploy_key_public_key is defined/)
  // Written as a regex match so the playbook holds no literal key-type prefix (the test below forbids it).
  assert.match(assertTask.text, /deploy_key_public_key is match\('\^\(ssh\|ecdsa\)-'\)/)
  assert.match(assertTask.text, /fail_msg:/)
  assert.match(assertTask.text, /-e/)
  assert.match(assertTask.text, /nothing was changed/i)
  const order = tasks().map((task) => task.name)
  assert.ok(order.indexOf(assertTask.name) < order.findIndex((name) => /authorized/i.test(name)), 'the key assert must come before the authorized_key task')
})

test('the playbook stats the wrapper and asserts it is a regular file with the execute bit, before any change', () => {
  const stat = taskUsing('ansible.builtin.stat', (task) => /scripts\/deploy-wrapper\.sh/.test(task.text))
  assert.match(stat.text, /\{\{ app_dir \}\}\/scripts\/deploy-wrapper\.sh/)
  const check = taskUsing('ansible.builtin.assert', (task) => /wrapper/i.test(task.text) || /deploy-wrapper/.test(task.text))
  assert.match(check.text, /stat\.exists/)
  assert.match(check.text, /stat\.isreg/)
  assert.match(check.text, /stat\.executable|stat\.mode/)
  assert.match(check.text, /deploy\.yml/)
  assert.match(check.text, /nothing was changed/i)
  const order = tasks().map((task) => task.name)
  assert.ok(order.indexOf(check.name) < order.findIndex((name) => /authorized/i.test(name)), 'the wrapper check must come before the authorized_key task')
})

test('the new key entry uses ansible.posix.authorized_key, state present, for deploy_user, with the forced command and four no- options', () => {
  const add = taskUsing('ansible.posix.authorized_key', (task) => !/absent/.test(task.text))
  assert.match(add.text, /^ {8}user: "?\{\{ deploy_user \}\}"?\s*$/m)
  assert.match(add.text, /^ {8}key: "?\{\{ deploy_key_public_key \}\}"?\s*$/m)
  assert.match(add.text, /^ {8}state: present\s*$/m)
  const options = /^ {8}key_options: "?(.*?)"?\s*$/m.exec(add.text)
  assert.ok(options, 'the new key entry needs key_options')
  const value = options[1]
  assert.ok(value.startsWith('command="{{ app_dir }}/scripts/deploy-wrapper.sh"'), `key_options must start with the forced command, got: ${value}`)
  for (const option of ['no-pty', 'no-port-forwarding', 'no-agent-forwarding', 'no-X11-forwarding']) {
    assert.ok(value.split(',').includes(option), `key_options needs ${option}`)
  }
  assert.equal(
    value,
    'command="{{ app_dir }}/scripts/deploy-wrapper.sh",no-pty,no-port-forwarding,no-agent-forwarding,no-X11-forwarding',
  )
})

test('the retired-key removal uses state absent and runs only when deploy_key_retired_public_key is defined', () => {
  const remove = taskUsing('ansible.posix.authorized_key', (task) => /state: absent/.test(task.text))
  assert.match(remove.text, /^ {8}user: "?\{\{ deploy_user \}\}"?\s*$/m)
  assert.match(remove.text, /^ {8}key: "?\{\{ deploy_key_retired_public_key \}\}"?\s*$/m)
  assert.match(remove.text, /^ {6}when: deploy_key_retired_public_key is defined\s*$/m)
})

test('the playbook holds no key material: no ssh- or ecdsa- string and no PEM block', () => {
  assert.doesNotMatch(playbook(), /ssh-/)
  assert.doesNotMatch(playbook(), /ecdsa-/)
  assert.doesNotMatch(playbook(), /-----BEGIN/)
})

test('the playbook comments say it is additive, the key is an extra var, and site.yml and deploy.yml do not run it', () => {
  const text = playbook()
  assert.match(text, /#.*additive/i)
  assert.match(text, /#.*extra var/i)
  assert.match(text, /#.*site\.yml/)
  assert.match(text, /#.*deploy\.yml/)
  for (const other of ['site.yml', 'deploy.yml']) {
    assert.doesNotMatch(readFileSync(path.join(ansibleDir, other), 'utf8'), /deploy-key/, `${other} must not run deploy-key.yml`)
  }
})

test('ansible-playbook --syntax-check passes on ansible/deploy-key.yml', { skip: skipNoPlaybook }, () => {
  const result = spawnSync('ansible-playbook', ['deploy-key.yml', '--syntax-check', '-e', 'deploy_key_public_key=ssh-ed25519 AAAAFAKEKEYFORSYNTAXONLY test@example'], {
    cwd: ansibleDir,
    encoding: 'utf8',
    env: { ...process.env, ANSIBLE_CONFIG: path.join(ansibleDir, 'ansible.cfg') },
  })
  assert.equal(result.status, 0, result.stdout + result.stderr)
})

test('ansible-lint passes on ansible/deploy-key.yml', { skip: skipNoLint }, () => {
  const result = spawnSync('ansible-lint', ['ansible/deploy-key.yml'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, ANSIBLE_CONFIG: path.join(ansibleDir, 'ansible.cfg') },
  })
  assert.equal(result.status, 0, result.stdout + result.stderr)
})

// The text under a "## <name>" heading, up to the next "## " heading.
function section(name) {
  const text = doc()
  const match = new RegExp(`^## ${name}\\s*$`, 'm').exec(text)
  assert.ok(match, `docs/deploy-keys.md needs a "## ${name}" section`)
  const rest = text.slice(match.index + match[0].length)
  const next = rest.search(/^## /m)
  return rest.slice(0, next === -1 ? undefined : next)
}

const numbered = (name) => section(name).split('\n').filter((line) => /^\d+\. /.test(line))

test('rotation steps 2 and 5 name ansible/deploy-key.yml and say it has not run on any host', () => {
  const steps = numbered('Rotation')
  for (const index of [1, 4]) {
    assert.match(steps[index], /ansible\/deploy-key\.yml/, `rotation step ${index + 1} must name ansible/deploy-key.yml`)
    assert.match(steps[index], /not (been )?run on any host/, `rotation step ${index + 1} must say the playbook has not run on any host`)
    assert.match(steps[index], /planned/, `rotation step ${index + 1} stays marked planned`)
  }
  assert.doesNotMatch(steps[1], /no Ansible task does this yet/)
})

test('Remaining keeps every Done when item and adds the host ansible gap', () => {
  const bullets = section('Remaining').split('\n').filter((line) => line.startsWith('- '))
  assert.equal(bullets.length, 10, 'Remaining needs the nine open Done when items plus the ansible gap')
  assert.ok(
    bullets.some((line) => /ansible/i.test(line) && /exit(s)? 127|127/.test(line) && /site\.yml/.test(line)),
    'Remaining needs a bullet that says the wrapper exits 127 because site.yml does not install ansible',
  )
})
