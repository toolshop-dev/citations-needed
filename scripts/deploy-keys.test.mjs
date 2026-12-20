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

// The numbered steps in a section, in order, as their text.
function numbered(name) {
  return section(name).split('\n').filter((line) => /^\d+\. /.test(line))
}

// The inventory table rows, as arrays of trimmed cells, header and separator removed.
function inventoryRows() {
  const lines = section('Inventory').split('\n').filter((line) => line.trim().startsWith('|'))
  return lines.slice(2).map((line) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim()))
}

// Patterns for values that must never be written into the document. Each is [name, regex].
const SECRET_PATTERNS = [
  ['IPv4 literal', /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/],
  ['IPv6 literal', /\b(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}\b/i],
  ['PEM block', /-----BEGIN/],
  ['ssh or ecdsa public key type', /\b(?:ssh|ecdsa|sk)-(?:rsa|ed25519|ecdsa|dss)\b|\becdsa-sha2-/i],
  ['Scaleway key string', /\bscw[a-z0-9]{12,}/i],
  ['prefixed token (sk_live_, client_, key-, and similar)', /\b(?:sk|pk|rk|ak|key|token|secret|client)[_-][A-Za-z0-9_-]{16,}/i],
  ['UUID', /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i],
  ['long hex run', /\b[0-9a-f]{32,}\b/i],
  ['long base64 run', /\b[A-Za-z0-9+/]{40,}={0,2}(?!\w)/],
]
const secretHits = (text) => SECRET_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name)

// Terms for the parts of the design that do not exist yet. A line that uses one must say planned or pending.
const UNBUILT_TERMS = [/forced[- ]command/i, /deploy wrapper/i, /CI IAM application/, /through Ansible/, /deploy user/, /Secret Manager/]

test('inventory lists each credential the issue names, by name only', () => {
  const inventory = section('Inventory')
  assert.match(inventory, /deploy SSH key/i)
  assert.match(inventory, /Scaleway API key/i)
  assert.match(inventory, /registry credentials/i)
  assert.match(inventory, /WorkOS/i)
  assert.match(inventory, /backup bucket key/i)
  assert.equal(inventoryRows().length, 6, 'the inventory table needs one row per credential')
})

test('inventory intro says locations and users are as the design states them, not yet checked in the Scaleway console', () => {
  const inventory = section('Inventory')
  assert.match(inventory, /as the design states them/)
  assert.match(inventory, /not yet checked in the Scaleway console/)
})

test('inventory table has the columns Credential, Owner, Location, User, Last rotated', () => {
  const header = section('Inventory').split('\n').find((line) => line.trim().startsWith('|'))
  assert.ok(header, 'the inventory needs a table')
  const cells = header.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim())
  assert.deepEqual(cells, ['Credential', 'Owner', 'Location', 'User', 'Last rotated'])
})

test('every inventory row has a Last rotated cell that is exactly "not recorded" or a YYYY-MM-DD date', () => {
  const rows = inventoryRows()
  assert.ok(rows.length > 0, 'no inventory rows were read')
  for (const row of rows) {
    const last = row[4]
    assert.ok(last === 'not recorded' || /^\d{4}-\d{2}-\d{2}$/.test(last), `bad Last rotated cell in row "${row[0]}": ${last}`)
  }
})

test('the inventory section says unrecorded dates are filled from the Scaleway console', () => {
  assert.match(section('Inventory'), /fill each Last rotated cell from the Scaleway console/i)
})

test('the document holds no secret value, IP address, UUID or key material', () => {
  assert.deepEqual(secretHits(doc()), [])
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

test('access model and rotation mark unbuilt pieces as planned or pending, not as present fact', () => {
  const lines = [...section('Access model').split('\n'), ...section('Rotation').split('\n')]
  const unmarked = lines.filter((line) => UNBUILT_TERMS.some((term) => term.test(line)) && !/planned|pending/i.test(line))
  assert.deepEqual(unmarked, [])
})

test('access model cites the public-docs limit for IAM certificates and Key Manager, with the Findings section', () => {
  const model = section('Access model')
  assert.doesNotMatch(model, /Scaleway IAM does not issue/)
  assert.match(model, /as far as the public docs we checked show/)
  assert.ok((model.match(/as far as the public docs we checked show/g) || []).length >= 2, 'both vendor claims need the hedge')
  assert.match(model, /Findings section of issue #174/)
})

test('rotation runbook lists the six steps in order, with the old key entry removed before the refusal check', () => {
  const steps = numbered('Rotation')
  assert.equal(steps.length, 6, 'rotation needs six numbered steps')
  const expected = [
    /new secret version/i,
    /authorized_keys.*Ansible|Ansible.*authorized_keys/i,
    /deploy with the new key/i,
    /disable the old version.*after one successful deploy cycle|after one successful deploy cycle.*disable/i,
    /remove the old key.*authorized_keys|authorized_keys.*remove the old key/i,
    /old key.*refused|refused.*old key/i,
  ]
  expected.forEach((pattern, i) => assert.match(steps[i], pattern, `step ${i + 1} is out of place or wrong`))
})

test('rotation says the deploy key is rotated every 90 days and on demand', () => {
  const rotation = section('Rotation')
  assert.match(rotation, /every 90 days/)
  assert.match(rotation, /on demand/)
})

test('break-glass has a numbered procedure of at least three steps, and the last step revokes the role', () => {
  const steps = numbered('Break-glass')
  assert.ok(steps.length >= 3, `break-glass needs at least three numbered steps, found ${steps.length}`)
  assert.match(steps[steps.length - 1], /revoke/i)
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

// One bullet per Done when item this PR does not cover, each matched by the start of its bullet text.
const REMAINING_ITEMS = [
  ['deploy user', /^Each host has a deploy user/],
  ['IAM identities', /^CI and the operator each have an IAM identity/],
  ['laptop deploy', /^A laptop deploy/],
  ['CI deploy and log check', /^A CI deploy succeeds/],
  ['revoke test', /^Revoking the operator's policy/],
  ['staging rotation', /^A rotation runs end to end/],
  ['production approval and tag gate', /^The production environment/],
  ['break-glass role creation', /^The step to create the break-glass role itself/],
  ['last-rotation dates from the console', /^The Last rotated cells/],
]

test('Remaining has one bullet per uncovered Done when item', () => {
  const bullets = section('Remaining').split('\n').filter((line) => line.startsWith('- ')).map((line) => line.slice(2))
  assert.ok(bullets.length >= REMAINING_ITEMS.length, `Remaining needs at least ${REMAINING_ITEMS.length} bullets, found ${bullets.length}`)
  const indexes = REMAINING_ITEMS.map(([name, pattern]) => {
    const index = bullets.findIndex((bullet) => pattern.test(bullet))
    assert.notEqual(index, -1, `Remaining has no bullet for: ${name}`)
    return index
  })
  assert.equal(new Set(indexes).size, indexes.length, 'each item needs its own bullet')
})

test('Deploy path: the forced command runs the wrapper, CI and the operator call it over SSH, the host runs Ansible against itself, and the ref is validated', () => {
  const deployPath = section('Deploy path')
  assert.match(deployPath, /forced command/)
  assert.match(deployPath, /scripts\/deploy-wrapper\.sh/)
  assert.match(deployPath, /over SSH/)
  assert.match(deployPath, /localhost/)
  assert.match(deployPath, /40-hex commit SHA or a tag/)
  assert.match(deployPath, /planned/)
})

test('the laptop side is the operator wrapper, and "deploy wrapper" appears only in the Deploy path section', () => {
  const laptopLine = section('Access model').split('\n').find((line) => /laptop/.test(line))
  assert.ok(laptopLine, 'the Access model needs a laptop line')
  assert.match(laptopLine, /operator wrapper/)
  const outside = doc().replace(section('Deploy path'), '')
  assert.doesNotMatch(outside, /deploy wrapper/)
})

test('Deploy path says a 40-character lowercase hex string is a SHA and any other hex string is a tag name', () => {
  const deployPath = section('Deploy path')
  assert.match(deployPath, /40-character lowercase hex string is a SHA/)
  assert.match(deployPath, /any other hex string is read as a tag name/i)
})

test('the forced-command conflict note is gone, because the decision is made', () => {
  const text = doc()
  assert.doesNotMatch(text, /Forced-command decision/)
  assert.doesNotMatch(text, /ansible-over-SSH/)
  assert.doesNotMatch(text, /not built here/)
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
