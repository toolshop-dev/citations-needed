// Resolves the signed-in owner of a request from the WorkOS session cookie, and sets the cookie
// when the session was refreshed. The gate in app.ts runs this once per request, and the routes
// read the owner from res.locals.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Database } from './db/client.ts'
import { ownerForUser } from './data/users.ts'
import { PENDING_COOKIE, SESSION_COOKIE, type SessionService } from './session.ts'

/** The value of one cookie from a Cookie header, or undefined. */
export function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? '').split(';')) {
    const eq = part.indexOf('=')
    if (eq < 0) continue
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim()
  }
  return undefined
}

export function sessionCookie(value: string, secure: boolean): string {
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`
}

// The pending-verification cookie: sent to the sign-in routes only, and gone ten minutes after the 403.
export function pendingCookie(value: string, secure: boolean): string {
  return `${PENDING_COOKIE}=${value}; Path=/api/sign-in; Max-Age=600; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`
}

export function clearSessionCookie(secure: boolean): string {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`
}

export type OwnerResolver = (req: IncomingMessage, res: ServerResponse) => Promise<number | undefined>

/**
 * The owner row for the request's session. A refreshed session is sent back in Set-Cookie, and the
 * request's own Cookie header is updated so a later read in the same request does not reuse the old
 * session.
 */
export function createOwnerResolver(db: Database, session: SessionService, secure: boolean): OwnerResolver {
  return async (req, res) => {
    const sealed = readCookie(req.headers.cookie, SESSION_COOKIE)
    const checked = await session.check(sealed)
    if (!checked) return undefined
    if (checked.sealedSession) {
      res.appendHeader('Set-Cookie', sessionCookie(checked.sealedSession, secure))
      req.headers.cookie = `${SESSION_COOKIE}=${checked.sealedSession}`
    }
    return ownerForUser(db, checked.user)
  }
}

/** Refuses a request the gate did not give an owner. The gate in app.ts sets res.locals.ownerId first. */
export function requireOwner(_req: IncomingMessage, res: ServerResponse & { locals: Record<string, unknown> }, next: () => void) {
  if (typeof res.locals.ownerId !== 'number') {
    res.statusCode = 401
    res.end()
    return
  }
  next()
}
