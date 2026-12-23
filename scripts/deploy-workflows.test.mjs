import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const hasRuby = spawnSync('ruby', ['-v'], { encoding: 'utf8' }).status === 0
const skipNoRuby = hasRuby ? false : 'ruby is not on PATH'
const STAGING = '.github/workflows/deploy-staging.yml'
const PRODUCTION = '.github/workflows/deploy-production.yml'

// Parses a workflow with Ruby's YAML (Psych), which fails on invalid YAML. Psych reads the key `on` as true.
function workflow(file) {
  const full = path.join(root, file)
  assert.ok(existsSync(full), `${file} must exist`)
  const result = spawnSync('ruby', ['-ryaml', '-rjson', '-e', 'puts JSON.generate(YAML.load_file(ARGV[0]))', full], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  const doc = JSON.parse(result.stdout)
  doc.on = doc.on ?? doc['true']
  return doc
}

const text = (file) => readFileSync(path.join(root, file), 'utf8')
// Every `run:` script in a workflow, joined, so checks look only at what the shell executes.
const runScripts = (doc) => Object.values(doc.jobs).flatMap((job) => job.steps.map((s) => s.run ?? '')).join('\n')
const steps = (doc, job) => doc.jobs[job].steps

test('both workflows parse as YAML', { skip: skipNoRuby }, () => {
  workflow(STAGING)
  workflow(PRODUCTION)
})

test('no workflow triggers on pull_request, which would run deploys from forks', { skip: skipNoRuby }, () => {
  for (const file of [STAGING, PRODUCTION]) {
    const on = workflow(file).on
    assert.ok(!('pull_request' in on) && !('pull_request_target' in on), `${file} must not trigger on pull requests`)
  }
})

test('every workflow has read-only token permissions', { skip: skipNoRuby }, () => {
  for (const file of [STAGING, PRODUCTION]) assert.deepEqual(workflow(file).permissions, { contents: 'read' }, file)
})

test('staging triggers on a push to main only', { skip: skipNoRuby }, () => {
  const on = workflow(STAGING).on
  assert.deepEqual(Object.keys(on), ['push'])
  assert.deepEqual(on.push.branches, ['main'])
  assert.equal(on.push.tags, undefined)
})

test('staging builds and pushes the image tagged with the commit SHA, gated on DEPLOY_ENABLED', { skip: skipNoRuby }, () => {
  const build = workflow(STAGING).jobs.build
  assert.match(String(build.if), /vars\.DEPLOY_ENABLED == 'true'/)
  const push = build.steps.find((s) => String(s.uses).startsWith('docker/build-push-action'))
  assert.ok(push, 'the build job uses docker/build-push-action')
  assert.equal(push.with.push, true)
  assert.equal(push.with.target, 'runtime')
  assert.match(String(push.with.tags), /\$\{\{ github\.sha \}\}/)
})

test('staging serializes whole runs (build and deploy) in the deploy-host group, so an older build cannot deploy last', { skip: skipNoRuby }, () => {
  // Workflow-level, so a run's build is not overtaken by a later run's deploy (a slower older build would roll the host back).
  assert.deepEqual(workflow(STAGING).concurrency, { group: 'deploy-host', 'cancel-in-progress': false })
})

test('staging deploy waits for the build, runs the deploy step with the commit SHA', { skip: skipNoRuby }, () => {
  const deploy = workflow(STAGING).jobs.deploy
  assert.deepEqual([].concat(deploy.needs), ['build'])
  assert.match(String(deploy.if), /vars\.DEPLOY_ENABLED == 'true'/)
  const run = deploy.steps.find((s) => /scripts\/ci-deploy\.sh/.test(s.run ?? ''))
  assert.ok(run, 'the deploy job runs scripts/ci-deploy.sh')
  assert.match(run.run, /scripts\/ci-deploy\.sh "\$\{\{ github\.sha \}\}"/)
})

test('production triggers on a push of the production tag only', { skip: skipNoRuby }, () => {
  const on = workflow(PRODUCTION).on
  assert.deepEqual(Object.keys(on), ['push'])
  assert.deepEqual(on.push.tags, ['production'])
  assert.equal(on.push.branches, undefined)
})

test('production runs in the production environment, so approval gates it', { skip: skipNoRuby }, () => {
  assert.equal(workflow(PRODUCTION).jobs.deploy.environment, 'production')
})

test('production shares the deploy-host group with staging and never cancels a run', { skip: skipNoRuby }, () => {
  const job = workflow(PRODUCTION).jobs.deploy
  assert.deepEqual(job.concurrency, { group: 'deploy-host', 'cancel-in-progress': false })
  assert.deepEqual(job.concurrency, workflow(STAGING).concurrency)
})

test('production resolves the tag to a commit first, and deploys that SHA, not the tag name', { skip: skipNoRuby }, () => {
  const s = steps(workflow(PRODUCTION), 'deploy')
  const resolve = s.findIndex((step) => /rev-parse/.test(step.run ?? '') && /production\^\{commit\}/.test(step.run ?? ''))
  const deploy = s.findIndex((step) => /scripts\/ci-deploy\.sh/.test(step.run ?? ''))
  assert.ok(resolve !== -1, 'a step resolves production^{commit}')
  assert.ok(deploy > resolve, 'the deploy step runs after the resolve step')
  assert.match(s[deploy].run, /scripts\/ci-deploy\.sh "\$\{\{ steps\.[\w-]+\.outputs\.sha \}\}"/)
  assert.ok(!/ci-deploy\.sh[^\n]*github\.ref_name/.test(s[deploy].run), 'not the tag name')
})

test('production records the deployed SHA in the job summary', { skip: skipNoRuby }, () => {
  const s = steps(workflow(PRODUCTION), 'deploy')
  assert.ok(s.some((step) => /GITHUB_STEP_SUMMARY/.test(step.run ?? '') && /outputs\.sha|steps\.[\w-]+\.outputs\.sha/.test(step.run ?? '')), 'a step writes the SHA to GITHUB_STEP_SUMMARY')
})

test('production runs deploy-verify with --backup after the deploy, and a failure is not continued past', { skip: skipNoRuby }, () => {
  const s = steps(workflow(PRODUCTION), 'deploy')
  const deploy = s.findIndex((step) => /scripts\/ci-deploy\.sh/.test(step.run ?? ''))
  const verify = s.findIndex((step) => /scripts\/deploy-verify\.mjs/.test(step.run ?? ''))
  assert.ok(verify > deploy, 'verify runs after the deploy')
  assert.match(s[verify].run, /--backup/)
  assert.match(s[verify].run, /--site "\$SITE"/)
  assert.ok(!('continue-on-error' in s[verify]), 'a failed check must fail the job')
})

test('no workflow puts continue-on-error on a deploy or verify step', { skip: skipNoRuby }, () => {
  for (const file of [STAGING, PRODUCTION]) {
    for (const job of Object.values(workflow(file).jobs)) {
      for (const step of job.steps) assert.ok(!('continue-on-error' in step), `${file}: ${step.name ?? step.uses ?? step.run}`)
    }
  }
})

test('no run script reads a github.event field or a secret directly', { skip: skipNoRuby }, () => {
  for (const file of [STAGING, PRODUCTION]) {
    const scripts = runScripts(workflow(file))
    assert.ok(!/github\.event/.test(scripts), `${file} must not interpolate event fields into run scripts`)
    assert.ok(!/secrets\./.test(scripts), `${file} must pass secrets through env, not into run scripts`)
  }
})

test('the workflows never echo a secret or the host into the log', { skip: skipNoRuby }, () => {
  for (const file of [STAGING, PRODUCTION]) {
    const scripts = runScripts(workflow(file))
    assert.ok(!/echo[^\n]*\$\{?(DEPLOY_HOST|PRODUCTION_ADDRESS|PRODUCTION_SITE|STAGING_HOST)/.test(scripts), `${file} echoes a host`)
  }
})

test('production reads its host, site and keys from secrets, not from the repo', { skip: skipNoRuby }, () => {
  const src = text(PRODUCTION)
  assert.match(src, /secrets\.PRODUCTION_DEPLOY_KEY/)
  assert.match(src, /secrets\.PRODUCTION_KNOWN_HOSTS/)
  assert.match(src, /secrets\.PRODUCTION_ADDRESS/)
  assert.match(src, /secrets\.PRODUCTION_SITE/)
  assert.ok(!/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/.test(src), 'no IP address in the workflow')
})

test('production refreshes the apt index before it installs nmap', { skip: skipNoRuby }, () => {
  const run = steps(workflow(PRODUCTION), 'deploy').find((step) => /nmap/.test(step.run ?? ''))?.run ?? ''
  assert.match(run, /apt-get update[\s\S]*apt-get install -y nmap/)
})
