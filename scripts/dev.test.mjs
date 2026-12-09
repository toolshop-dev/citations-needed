import assert from 'node:assert/strict'
import { test } from 'node:test'
import { devCommands } from './dev.mjs'

test('dev starts exactly the server and the front end', () => {
  assert.deepEqual(devCommands(), [
    { name: 'server', command: 'npm', args: ['--prefix', 'server', 'run', 'dev'] },
    { name: 'web', command: 'npm', args: ['--prefix', 'web', 'run', 'dev'] },
  ])
})
