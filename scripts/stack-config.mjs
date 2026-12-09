// Prints the resolved compose.yaml (docker compose config --format json) with secret values redacted.
// Compose prints env_file values in full, so this wrapper replaces the value of every variable whose
// name matches SECRET_NAME with <redacted>. The variable names stay, so the output shows what each service gets.
import { spawnSync } from 'node:child_process'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const SECRET_NAME = /PASSWORD|SECRET|KEY|DATABASE_URL/

const result = spawnSync('docker', ['compose', '-f', 'compose.yaml', 'config', '--format', 'json'], { cwd: root, encoding: 'utf8' })
if (result.status !== 0) {
  process.stderr.write(result.stderr)
  process.exitCode = result.status ?? 1
} else {
  const config = JSON.parse(result.stdout)
  for (const service of Object.values(config.services ?? {})) {
    for (const name of Object.keys(service.environment ?? {})) {
      if (SECRET_NAME.test(name)) service.environment[name] = '<redacted>'
    }
  }
  process.stdout.write(`${JSON.stringify(config, null, 2)}\n`)
}
