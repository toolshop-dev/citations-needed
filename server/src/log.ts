// The server's logger. One line per event: a JSON object when NODE_ENV is production, readable text
// otherwise. Every line carries the request ID of the request being handled, taken from AsyncLocalStorage,
// so a line written from deep inside a service call still names its request. Output passes through redact.ts.
import { AsyncLocalStorage } from 'node:async_hooks'
import { redact } from './redact.ts'

export type Level = 'debug' | 'info' | 'warn' | 'error'
type Fields = Record<string, unknown>

const RANK: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 }
const requestScope = new AsyncLocalStorage<{ requestId: string }>()

/** Runs fn with requestId as the request ID of every log line written inside it, including after awaits. */
export function withRequestId<T>(requestId: string, fn: () => T): T {
  return requestScope.run({ requestId }, fn)
}

export function currentRequestId(): string | undefined {
  return requestScope.getStore()?.requestId
}

// The format and the level follow NODE_ENV, so no new setting is needed. Production keeps info and above.
const isProduction = () => process.env.NODE_ENV === 'production'
const enabled = (level: Level) => !isProduction() || RANK[level] >= RANK.info

// Looked up at each call, so a test's console spy and a changed NODE_ENV both take effect.
const write: Record<Level, (line: string) => void> = {
  debug: (line) => console.log(line),
  info: (line) => console.log(line),
  warn: (line) => console.warn(line),
  error: (line) => console.error(line),
}

function readable(value: unknown): string {
  if (typeof value === 'string') return /\s/.test(value) ? JSON.stringify(value) : value
  return JSON.stringify(value)
}

function emit(level: Level, msg: string, fields: Fields = {}) {
  if (!enabled(level)) return
  const requestId = currentRequestId() ?? null
  const time = new Date().toISOString()
  const defined = Object.entries(fields).filter(([, value]) => value !== undefined)
  // Every string is redacted as it is written, so a secret cannot leave through a field or the message.
  const line = isProduction()
    ? JSON.stringify({ level, time, msg, requestId, ...Object.fromEntries(defined) }, (_key, value) =>
        typeof value === 'string' ? redact(value) : value,
      )
    : [
        time,
        level.toUpperCase(),
        `requestId=${requestId ?? '-'}`,
        redact(msg),
        ...defined.map(([key, value]) => `${key}=${redact(readable(value))}`),
      ].join(' ')
  write[level](line)
}

export const logger = {
  debug: (msg: string, fields?: Fields) => emit('debug', msg, fields),
  info: (msg: string, fields?: Fields) => emit('info', msg, fields),
  warn: (msg: string, fields?: Fields) => emit('warn', msg, fields),
  error: (msg: string, fields?: Fields) => emit('error', msg, fields),
}

/** The fields that name an error without its message: the class, and the status and code a service gave. */
export function errorFields(error: unknown): Fields {
  if (!(error instanceof Error)) return { errorName: 'non-error' }
  const { status, statusCode, code } = error as { status?: unknown; statusCode?: unknown; code?: unknown }
  return {
    errorName: error.name,
    status: typeof status === 'number' ? status : typeof statusCode === 'number' ? statusCode : undefined,
    code: typeof code === 'string' ? code : undefined,
  }
}
