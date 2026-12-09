import { spawn } from 'node:child_process'

export function devCommands() {
  return [
    { name: 'server', command: 'npm', args: ['--prefix', 'server', 'run', 'dev'] },
    { name: 'web', command: 'npm', args: ['--prefix', 'web', 'run', 'dev'] },
  ]
}

function main() {
  const children = []
  let stopping = false
  const stopAll = (signal = 'SIGTERM') => {
    stopping = true
    for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill(signal)
  }

  for (const { name, command, args } of devCommands()) {
    const child = spawn(command, args, { stdio: 'inherit' })
    children.push(child)
    child.on('exit', (code, signal) => {
      if (!stopping) {
        console.error(`${name} stopped (${signal ?? `exit ${code}`}); stopping the other process`)
        process.exitCode = code || 1
      }
      stopAll()
    })
  }

  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stopAll(signal))
}

if (import.meta.main) main()
