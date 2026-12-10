import { WorkOS } from '@workos-inc/node'
import { createApp } from './app.ts'
import { loadConfig } from './config.ts'
import { createDatabase } from './db/client.ts'
import { logger } from './log.ts'
import { setKnownSecrets } from './redact.ts'
import { createSessionService } from './session.ts'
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
  // The config errors name a variable, never its value, so the message is safe to log.
  logger.error('startup failed', { reason: error instanceof Error ? error.message : String(error) })
  process.exit(1)
}

// Every configured secret is removed from log output, wherever it appears. The OpenAlex key is read once here.
const openAlex = openAlexConfig(process.env)
setKnownSecrets([config.workos.apiKey, config.workos.cookiePassword, config.anthropicApiKey, openAlex.apiKey])

const { pool, db } = createDatabase(config.databaseUrl)
const workos = new WorkOS(config.workos.apiKey)
const secureCookie = /^https:/i.test(config.workos.redirectUri)

const app = createApp({
  session: createSessionService({
    userManagement: workos.userManagement,
    clientId: config.workos.clientId,
    redirectUri: config.workos.redirectUri,
    cookiePassword: config.workos.cookiePassword,
  }),
  secureCookie,
  appOrigin: new URL(config.workos.redirectUri).origin,
  webDistDir: config.webDistDir,
  ping: () => pool.query('select 1'),
  db,
  pipeline: {
    config: pipelineConfig,
    registry: createModelRegistry({ anthropicApiKey: config.anthropicApiKey }),
    search: createPipelineSearch(createJsonGet(), openAlex),
  },
})

app.listen(config.port, () => {
  logger.info('listening', { port: config.port })
})
