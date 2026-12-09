import { createHash, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { AuthUser } from './config.ts'

// Hashing both sides gives timingSafeEqual inputs of equal length, which it requires.
const digest = (value: string) => createHash('sha256').update(value).digest()

function parseBasic(header: string | undefined): [name: string, password: string] | undefined {
  const match = /^Basic ([A-Za-z0-9+/]+={0,2})$/.exec(header ?? '')
  if (!match) return undefined
  const decoded = Buffer.from(match[1], 'base64').toString('utf8')
  const colon = decoded.indexOf(':')
  return colon < 0 ? undefined : [decoded.slice(0, colon), decoded.slice(colon + 1)]
}

export function basicAuth(users: AuthUser[]) {
  const expected = users.map((u) => ({ name: u.name, passwordDigest: digest(u.password) }))
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const [name = '', password = ''] = parseBasic(req.headers.authorization) ?? []
    const user = expected.find((u) => u.name === name)
    if (user && timingSafeEqual(digest(password), user.passwordDigest)) return next()
    res.setHeader('WWW-Authenticate', 'Basic realm="citations-needed"')
    res.statusCode = 401
    res.end()
  }
}
