// Prints the resolved compose.yaml (docker compose config --format json) with secret values redacted.
// Compose prints env_file values in full, so this wrapper replaces the value of every variable whose
// name matches SECRET_NAME with <redacted>. The variable names stay, so the output shows what each service gets.
import { spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = path.resolve(import.meta.dirname, '..')
// PASS also matches PASSWORD. URL is any *_URL, since a URL can carry a password (postgres://user:pass@host).
const SECRET_NAME = /PASSWORD|PASS|SECRET|KEY|TOKEN|CREDENTIAL|PRIVATE|URL/

// Returns a copy of an environment object with the value of every secret-looking name replaced.
export function redactEnvironment(environment) {
  return Object.fromEntries(
    Object.entries(environment).map(([name, value]) => [name, SECRET_NAME.test(name) ? '<redacted>' : value]),
  )
}

function main() {
  const result = spawnSync('docker', ['compose', '-f', 'compose.yaml', 'config', '--format', 'json'], { cwd: root, encoding: 'utf8' })
  if (result.error) {
    process.stderr.write(`Could not run docker: ${result.error.message}\n`)
    process.exitCode = 1
  } else if (result.status !== 0) {
    process.stderr.write(result.stderr)
    process.exitCode = result.status ?? 1
  } else {
    const config = JSON.parse(result.stdout)
    for (const service of Object.values(config.services ?? {})) {
      if (service.environment) service.environment = redactEnvironment(service.environment)
    }
    process.stdout.write(`${JSON.stringify(config, null, 2)}\n`)
  }
}

// realpath on both sides: a temp dir can be a symlink (/var -> /private/var on macOS).
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main()
