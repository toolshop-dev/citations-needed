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

test('the staging gate reads DEPLOY_ENABLED inside the staging environment', { skip: skipNoRuby }, () => {
  const gate = workflow(STAGING).jobs.gate
  assert.equal(gate.environment, 'staging')
  assert.equal(gate.needs, undefined)
  const run = gate.steps.map((st) => st.run ?? '').join('\n')
  assert.match(run, /enabled=true/)
  assert.equal(gate.steps[0].env.ENABLED, '${{ vars.DEPLOY_ENABLED }}')
})

test('staging builds and pushes the image tagged with the commit SHA, gated on the gate job', { skip: skipNoRuby }, () => {
  const build = workflow(STAGING).jobs.build
  assert.match(String(build.if), /needs\.gate\.outputs\.enabled == 'true'/)
  const push = build.steps.find((s) => String(s.uses).startsWith('docker/build-push-action'))
  assert.ok(push, 'the build job uses docker/build-push-action')
  assert.equal(push.with.push, true)
  assert.equal(push.with.target, 'runtime')
  assert.match(String(push.with.tags), /\$\{\{ github\.sha \}\}/)
  assert.match(String(push.with.tags), /^\$\{\{ vars\.SCW_REGISTRY_HOST \}\}\//, 'the tag names the registry host, or Docker pushes to Docker Hub')
})

test('staging serializes whole runs (build and deploy) in its own deploy-staging group, so an older build cannot deploy last', { skip: skipNoRuby }, () => {
  // Workflow-level, so a run's build is not overtaken by a later run's deploy (a slower older build would roll the host back).
  assert.deepEqual(workflow(STAGING).concurrency, { group: 'deploy-staging', 'cancel-in-progress': false })
})

test('staging deploy waits for the build, runs the deploy step with the commit SHA', { skip: skipNoRuby }, () => {
  const deploy = workflow(STAGING).jobs.deploy
  assert.deepEqual([].concat(deploy.needs), ['build'])
  assert.match(String(deploy.if), /needs\.gate\.outputs\.enabled == 'true'/)
  const run = deploy.steps.find((s) => /scripts\/ci-deploy\.sh/.test(s.run ?? ''))
  assert.ok(run, 'the deploy job runs scripts/ci-deploy.sh')
  assert.match(run.run, /scripts\/ci-deploy\.sh "\$\{\{ github\.sha \}\}" "\$IMAGE_DIGEST"/)
  // A second env: block replaces the first when Ruby parses it, and GitHub rejects the file, so check both values.
  assert.equal(run.env.DEPLOY_HOST, '${{ secrets.DEPLOY_HOST }}', 'the deploy step still has the host')
  assert.equal(run.env.IMAGE_DIGEST, '${{ needs.build.outputs.digest }}', 'the deploy passes the digest the build pushed')
  assert.match(String(workflow(STAGING).jobs.build.outputs.digest), /steps\.build\.outputs\.digest/, 'the build job outputs the digest')
})

test('production triggers on a push of the production tag only', { skip: skipNoRuby }, () => {
  const on = workflow(PRODUCTION).on
  assert.deepEqual(Object.keys(on), ['push'])
  assert.deepEqual(on.push.tags, ['production'])
  assert.equal(on.push.branches, undefined)
})

test('every action in the deploy workflows is pinned to a full commit SHA', () => {
  for (const file of [STAGING, PRODUCTION]) {
    const text = readFileSync(path.join(root, file), 'utf8')
    for (const match of text.matchAll(/uses:\s*(\S+)/g)) {
      if (match[1].startsWith('./')) continue
      assert.match(match[1], /@[0-9a-f]{40}$/, `${file}: ${match[1]} is not pinned to a commit SHA`)
    }
  }
})

test('staging jobs run in the staging environment, so its environment secrets reach them', { skip: skipNoRuby }, () => {
  for (const job of ['build', 'deploy']) assert.equal(workflow(STAGING).jobs[job].environment, 'staging', job)
})

test('staging fetches its deploy key from Secret Manager with the CI secret key, not from a GitHub secret', { skip: skipNoRuby }, () => {
  const text = readFileSync(path.join(root, STAGING), 'utf8')
  assert.ok(!/secrets\.STAGING_DEPLOY_KEY/.test(text), 'no copy of the deploy key is stored in GitHub')
  assert.match(text, /secrets\/\$SECRET_ID\/versions\/latest\/access/)
  assert.match(text, /SECRET_ID: \$\{\{ vars\.DEPLOY_SECRET_ID \}\}/)
  assert.match(text, /ssh-private-key: \$\{\{ steps\.fetch\.outputs\.key \}\}/)
})

test('production runs in the production environment, so approval gates it', { skip: skipNoRuby }, () => {
  assert.equal(workflow(PRODUCTION).jobs.deploy.environment, 'production')
})

test('production has its own deploy-production group, never shared with staging, and never cancels a run', { skip: skipNoRuby }, () => {
  const job = workflow(PRODUCTION).jobs.deploy
  assert.deepEqual(job.concurrency, { group: 'deploy-production', 'cancel-in-progress': false })
  assert.notEqual(job.concurrency.group, workflow(STAGING).concurrency.group, 'a staging run must never queue behind or cancel a production run')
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

test('production does not run deploy-verify: its ssh key is forced to the wrapper, so verify cannot run over it', { skip: skipNoRuby }, () => {
  // deploy-verify runs arbitrary commands over ssh. The deploy key's authorized_keys entry allows only the wrapper,
  // so verify would fail after a good deploy. It stays out until a read-only credential for it is decided (see PR).
  for (const step of steps(workflow(PRODUCTION), 'deploy')) assert.ok(!/deploy-verify/.test(step.run ?? ''), 'no deploy-verify step')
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
    assert.ok(!/echo[^\n]*\$\{?(DEPLOY_HOST|PRODUCTION_SITE|DEPLOY_HOST)/.test(scripts), `${file} echoes a host`)
  }
})

test('production reads its host, site and keys from secrets, not from the repo', { skip: skipNoRuby }, () => {
  const src = text(PRODUCTION)
  assert.match(src, /secrets\.PRODUCTION_DEPLOY_KEY/)
  assert.match(src, /secrets\.DEPLOY_KNOWN_HOSTS/)
  assert.match(src, /secrets\.DEPLOY_HOST/)
  assert.ok(!/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/.test(src), 'no IP address in the workflow')
})

// The production smoke test: runs from the runner over HTTPS, after the deploy, with no SSH to the host.
const smokeStep = () => steps(workflow(PRODUCTION), 'deploy').find((step) => /curl/.test(step.run ?? ''))

test('production has a smoke-test step, and it runs after the deploy step', { skip: skipNoRuby }, () => {
  const s = steps(workflow(PRODUCTION), 'deploy')
  const smoke = s.findIndex((step) => /curl/.test(step.run ?? ''))
  const deploy = s.findIndex((step) => /scripts\/ci-deploy\.sh/.test(step.run ?? ''))
  assert.ok(smoke !== -1, 'a smoke-test step exists')
  assert.ok(smoke > deploy, 'the smoke test runs after the deploy')
})

test('the smoke test takes the site from the SITE_URL variable, and masks it in the log', { skip: skipNoRuby }, () => {
  const smoke = smokeStep()
  assert.equal(smoke.env.SITE_URL, '${{ vars.SITE_URL }}')
  assert.match(smoke.run, /::add-mask::\$SITE_URL/)
  assert.doesNotMatch(smoke.run, /echo(?![^\n]*::add-mask::)[^\n]*\$(SITE_URL|\{SITE_URL\})/, 'the address is never echoed (masking is not echoing)')
})

test('the smoke test masks the bare host as well as the URL, so a curl error names nothing unmasked', { skip: skipNoRuby }, () => {
  const run = smokeStep().run
  assert.match(run, /::add-mask::\$host/)
  assert.match(run, /host=\$\{base#https:\/\/\}/)
})

test('the smoke test uses HTTPS only, in the script and for every request', { skip: skipNoRuby }, () => {
  const smoke = smokeStep()
  assert.match(smoke.run, /https:\/\/\*\)/, 'the script refuses an address that is not https://')
  const curls = smoke.run.split('\n').filter((line) => /\bcurl\b/.test(line))
  assert.ok(curls.length >= 2, 'the smoke test makes at least two requests')
  for (const line of curls) assert.match(line, /--proto '=https'/, line)
  assert.doesNotMatch(smoke.run, /http:\/\//, 'no plain http URL in the script')
})

test('the smoke test checks that /login answers and that / redirects to /login', { skip: skipNoRuby }, () => {
  const run = smokeStep().run
  assert.match(run, /\/login"/, 'requests /login')
  assert.match(run, /-w '%\{http_code\}'/, 'reads the status of the /login answer')
  assert.match(run, /"\$base\/"/, 'requests / unauthenticated')
  assert.match(run, /%\{redirect_url\}/, 'reads the redirect target without following it')
  assert.match(run, /"\$base\/login" \| "\$base\/login\?"\*/, 'the redirect must be to this site /login')
  assert.doesNotMatch(run, /\*\/login\|/, 'a suffix match would accept another host')
  assert.match(run, /exit 1/, 'fails the step when a check fails')
})

test('the smoke test does not use SSH, the host, a port scan, a backup check or deploy-verify', { skip: skipNoRuby }, () => {
  const smoke = smokeStep()
  assert.doesNotMatch(smoke.run, /\bssh\b|nmap|deploy-verify|backup|DEPLOY_HOST/)
  assert.ok(!('DEPLOY_HOST' in (smoke.env ?? {})) && !('ADDRESS' in (smoke.env ?? {})), 'no host address in its env')
  for (const step of steps(workflow(PRODUCTION), 'deploy')) {
    if (step === smoke) continue
    assert.doesNotMatch(step.run ?? '', /deploy-verify|nmap/, 'no other step runs the removed checks')
  }
})

test('staging has no smoke test in this PR', { skip: skipNoRuby }, () => {
  for (const job of Object.values(workflow(STAGING).jobs)) {
    for (const step of job.steps) assert.doesNotMatch(step.run ?? '', /smoke|\/login/i, 'staging must not run a smoke test')
  }
})

