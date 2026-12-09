import { createApp } from './app.ts'
import { loadConfig } from './config.ts'
import { createDatabase } from './db/client.ts'

let config: ReturnType<typeof loadConfig>
try {
  config = loadConfig()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}

const { pool } = createDatabase(config.databaseUrl)
const app = createApp({
  users: config.users,
  webDistDir: config.webDistDir,
  ping: () => pool.query('select 1'),
})

app.listen(config.port, () => {
  console.log(`listening on port ${config.port}`)
})
