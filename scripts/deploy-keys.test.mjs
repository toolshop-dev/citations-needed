import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const doc = () => readFileSync(path.join(root, 'docs/deploy-keys.md'), 'utf8')
const readme = () => readFileSync(path.join(root, 'README.md'), 'utf8')

// The text under a "## <name>" heading, up to the next "## " heading.
function section(name, text = doc()) {
  const match = new RegExp(`^## ${name}\\s*$`, 'm').exec(text)
  assert.ok(match, `docs/deploy-keys.md needs a "## ${name}" section`)
  const rest = text.slice(match.index + match[0].length)
  const next = rest.search(/^## /m)
  return rest.slice(0, next === -1 ? undefined : next)
}

// The inventory table rows, as arrays of trimmed cells, header and separator removed.
function inventoryRows() {
  const lines = section('Inventory').split('\n').filter((line) => line.trim().startsWith('|'))
  return lines.slice(2).map((line) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim()))
}

test('inventory lists each credential the issue names, by name only', () => {
  const inventory = section('Inventory')
  assert.match(inventory, /deploy SSH key/i)
  assert.match(inventory, /Scaleway API key/i)
  assert.match(inventory, /registry credentials/i)
  assert.match(inventory, /WorkOS/i)
  assert.match(inventory, /backup bucket key/i)
  assert.ok(inventoryRows().length >= 5, 'the inventory table needs one row per credential')
})

test('inventory table has the columns Credential, Owner, Location, User, Last rotated', () => {
  const header = section('Inventory').split('\n').find((line) => line.trim().startsWith('|'))
  assert.ok(header, 'the inventory needs a table')
  const cells = header.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim())
  assert.deepEqual(cells, ['Credential', 'Owner', 'Location', 'User', 'Last rotated'])
})

test('inventory records a last rotation date or says it is not recorded and filled from the Scaleway console', () => {
  const inventory = section('Inventory')
  for (const row of inventoryRows()) {
    const last = row[4]
    assert.ok(last === 'not recorded' || /^\d{4}-\d{2}-\d{2}$/.test(last), `bad last rotated cell: ${last}`)
  }
  assert.match(inventory, /not recorded/)
  assert.match(inventory, /Scaleway console/)
})

test('the document holds no secret value, IPv4 address or key material', () => {
  const text = doc()
  assert.doesNotMatch(text, /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/, 'no IPv4 literal')
  assert.doesNotMatch(text, /-----BEGIN/, 'no PEM block')
  assert.doesNotMatch(text, /\bssh-(rsa|ed25519|ecdsa|dss)\b/, 'no ssh- key string')
  assert.doesNotMatch(text, /\bSCW[A-Z0-9]{12,}/, 'no Scaleway key string')
})

test('access model names the service account, nl-ams key release, the CI bootstrap, the laptop wrapper and IAM user', () => {
  const model = section('Access model')
  assert.match(model, /service account/)
  assert.match(model, /nl-ams/)
  assert.match(model, /Secret Manager/)
  assert.match(model, /bootstrap credential/)
  assert.match(model, /GitHub environment secrets/)
  assert.match(model, /wrapper/)
  assert.match(model, /IAM user/)
})

test('rotation runbook lists the five steps in order', () => {
  const steps = section('Rotation').split('\n').filter((line) => /^\d+\. /.test(line))
  assert.equal(steps.length, 5, 'rotation needs five numbered steps')
  const expected = [
    /new secret version/i,
    /authorized_keys.*Ansible|Ansible.*authorized_keys/i,
    /deploy with the new key/i,
    /disable the old version.*after one successful deploy cycle|after one successful deploy cycle.*disable/i,
    /old key.*refused|refused.*old key/i,
  ]
  expected.forEach((pattern, i) => assert.match(steps[i], pattern, `step ${i + 1} is out of place or wrong`))
})

test('rotation says the deploy key is rotated every 90 days and on demand', () => {
  const rotation = section('Rotation')
  assert.match(rotation, /every 90 days/)
  assert.match(rotation, /on demand/)
})

test('break-glass section names the role, says it is logged, revoked after use, not a standing laptop key, and owner approval', () => {
  const breakGlass = section('Break-glass')
  assert.match(breakGlass, /role/)
  assert.match(breakGlass, /logged/)
  assert.match(breakGlass, /revoked after use/)
  assert.match(breakGlass, /does not use a standing laptop key/)
  assert.match(breakGlass, /repository owner approves/)
  assert.match(breakGlass, /not created yet/)
})

test('revoke section says that removing the identity policy stops the next secret read', () => {
  assert.match(section('Revoke'), /removing the identity's policy stops the next secret read/i)
})

test('Remaining names every Done when item this PR does not cover, and the forced-command decision', () => {
  const remaining = section('Remaining')
  assert.match(remaining, /deploy user/i)
  assert.match(remaining, /IAM identity with only the policies/)
  assert.match(remaining, /laptop deploy/i)
  assert.match(remaining, /CI deploy/)
  assert.match(remaining, /Revoking the operator's policy/)
  assert.match(remaining, /end to end/)
  assert.match(remaining, /production environment/)
  assert.match(remaining, /not recorded|last rotat/i)
  assert.match(remaining, /forced[- ]command/)
  assert.match(remaining, /#150/)
  assert.match(remaining, /not built here/)
})

test('README "Deploying to Scaleway" section links to docs/deploy-keys.md', () => {
  const text = readme()
  const start = text.indexOf('## Deploying to Scaleway')
  assert.notEqual(start, -1, 'README needs a "Deploying to Scaleway" section')
  const rest = text.slice(start + '## Deploying to Scaleway'.length)
  const next = rest.search(/^## /m)
  const body = rest.slice(0, next === -1 ? undefined : next)
  assert.match(body, /\]\(docs\/deploy-keys\.md\)/)
})
