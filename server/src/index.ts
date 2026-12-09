import { createApp } from './app.ts'
import { loadConfig } from './config.ts'
import { createDatabase } from './db/client.ts'
import { ensureUsers } from './data/users.ts'
import { createJsonGet } from './openalex/client.ts'
import { openAlexConfig } from './openalex/config.ts'
import { createPipelineSearch } from './openalex/pipeline-search.ts'
import { loadPipelineConfig } from './pipeline/config.ts'
import { createModelRegistry } from './pipeline/provider.ts'

let config: ReturnType<typeof loadConfig>
let pipelineConfig: ReturnType<typeof loadPipelineConfig>
try {
  config = loadConfig()
  pipelineConfig = loadPipelineConfig()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}

const { pool, db } = createDatabase(config.databaseUrl)
try {
  await ensureUsers(db, config.users)
} catch (error) {
  // The server still starts without the users: health reports the database, and the pipeline routes refuse callers.
  console.error(`could not sync users: ${error instanceof Error ? error.message : String(error)}`)
}

const app = createApp({
  users: config.users,
  webDistDir: config.webDistDir,
  ping: () => pool.query('select 1'),
  db,
  pipeline: {
    config: pipelineConfig,
    registry: createModelRegistry({ anthropicApiKey: config.anthropicApiKey }),
    search: createPipelineSearch(createJsonGet(), openAlexConfig(process.env)),
  },
})

app.listen(config.port, () => {
  console.log(`listening on port ${config.port}`)
})
