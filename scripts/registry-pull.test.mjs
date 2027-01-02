import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const file = path.join(root, 'ansible/registry-pull.yml')
const text = () => readFileSync(file, 'utf8')
const read = (name) => readFileSync(path.join(root, 'ansible', name), 'utf8')

// Splits the playbook into its tasks, keyed by the task name, so each test can check one task.
function tasks() {
  const parts = text().split(/\n {4}- name: /).slice(1)
  return parts.map((p) => ({ name: p.split('\n')[0], body: p }))
}
const task = (fragment) => {
  const found = tasks().find((t) => t.name.includes(fragment))
  assert.ok(found, `a task named like "${fragment}" is needed`)
  return found.body
}

test('ansible/registry-pull.yml exists and is a play with hosts: all', () => {
  assert.ok(existsSync(file), 'ansible/registry-pull.yml is missing')
  assert.match(text(), /^- name: .+\n {2}hosts: all\n/m)
})

test('the playbook is not run by site.yml or deploy.yml', () => {
  assert.doesNotMatch(read('site.yml'), /registry-pull/)
  assert.doesNotMatch(read('deploy.yml'), /registry-pull/)
})

test('the environment checks run before any fetch, and run on the operator machine', () => {
  const names = tasks().map((t) => t.name)
  const assertIdx = names.findIndex((n) => n.includes('Stop unless the operator'))
  const fetchIdx = names.findIndex((n) => n.includes('Read the latest version'))
  assert.ok(assertIdx !== -1 && fetchIdx !== -1 && assertIdx < fetchIdx, 'the assert must come before the fetch')
  assert.match(task('Stop unless the operator'), /delegate_to: localhost/)
})

test('the secret id and API key come from the environment, never from the repo', () => {
  const body = text()
  assert.match(body, /lookup\('ansible\.builtin\.env', 'REGISTRY_PULL_SECRET_ID'\)/)
  assert.match(body, /lookup\('ansible\.builtin\.env', 'SCW_SECRET_KEY'\)/)
  assert.doesNotMatch(body, /X-Auth-Token:\s*[A-Za-z0-9]{20,}/, 'no literal token')
  assert.doesNotMatch(body, /\bSCW[A-Z_]*\s*[:=]\s*["']?[0-9a-f-]{20,}/i, 'no literal Scaleway value')
})

test('the Secret Manager read uses the regional versions/latest/access URL, runs on the operator, and is no_log', () => {
  const t = task('Read the latest version')
  assert.match(t, /ansible\.builtin\.uri/)
  assert.match(t, /secret-manager\/v1beta1\/regions\/.*\/secrets\/.*\/versions\/latest\/access/)
  assert.match(t, /delegate_to: localhost/)
  assert.match(t, /no_log: true/)
  assert.match(t, /status_code: 200/)
})

test('the decoded value and every task that touches it are no_log', () => {
  for (const frag of ['Decode the pull credential', 'Check the pull credential', 'Write the pull credential', 'Remove the decoded value']) {
    assert.match(task(frag), /no_log: true/, `${frag} must be no_log`)
  }
})

test('the assert that refuses a bad credential is not no_log, so its fail_msg reaches the operator', () => {
  const t = task('Stop unless the pull credential')
  assert.doesNotMatch(t, /no_log/, 'no_log would hide the fail_msg and its instruction')
  assert.match(t, /that:\n\s+- pull_credential_ok \| bool/)
  assert.match(t, /Write the password alone/)
})

test('the file is written as a copy with mode 0600 for deploy_user, to registry_pull_secret_file', () => {
  const t = task('Write the pull credential')
  assert.match(t, /ansible\.builtin\.copy/)
  assert.match(t, /dest: "\{\{ registry_pull_secret_file \}\}"/)
  assert.match(t, /owner: "\{\{ deploy_user \}\}"/)
  assert.match(t, /mode: "0600"/)
})

test('an empty secret or one with a line break is refused before anything is written', () => {
  const names = tasks().map((t) => t.name)
  const checkIdx = names.findIndex((n) => n.includes('Check the pull credential'))
  const assertIdx = names.findIndex((n) => n.includes('Stop unless the pull credential'))
  const writeIdx = names.findIndex((n) => n.includes('Write the pull credential'))
  assert.ok(checkIdx !== -1 && checkIdx < assertIdx && assertIdx < writeIdx, 'the check, then the assert, must come before the write')
  const check = task('Check the pull credential')
  assert.match(check, /pull_credential_ok: "\{\{ registry_pull_password \| length > 0 and '\\n' not in registry_pull_password \}\}"/)
})

test('the playbook holds no secret value and no PEM block', () => {
  assert.doesNotMatch(text(), /-----BEGIN/)
  assert.doesNotMatch(text(), /\bsha256:[0-9a-f]{64}\b/)
})

test('the playbook names the operator identity and the permission it needs', () => {
  assert.match(text(), /SecretManagerSecretAccess/)
})
