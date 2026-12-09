// A fetch stub for page tests. Routes are "METHOD /api/path/:param"; an unmatched request throws,
// so a test fails on a call it did not expect.
import { vi } from "vitest"

export type Req = { method: string; path: string; params: Record<string, string>; body: unknown; signal?: AbortSignal | null }
export type Handler = (req: Req) => Response | Promise<Response>
export type Routes = Record<string, Handler>

export function json(body: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

function match(pattern: string, method: string, path: string): Record<string, string> | null {
  const [pm, pp] = pattern.split(" ", 2)
  if (pm !== method) return null
  const names: string[] = []
  const regex = new RegExp(
    "^" +
      pp.replace(/:([a-z]+)/g, (_, name: string) => {
        names.push(name)
        return "([^/]+)"
      }) +
      "$",
  )
  const m = regex.exec(path)
  if (!m) return null
  return Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])]))
}

export function stubApi(routes: Routes) {
  const fn = vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost")
    const method = (init?.method ?? "GET").toUpperCase()
    for (const [pattern, handler] of Object.entries(routes)) {
      const params = match(pattern, method, url.pathname)
      if (params) {
        const raw = typeof init?.body === "string" ? init.body : undefined
        return handler({ method, path: url.pathname, params, body: raw ? JSON.parse(raw) : undefined, signal: init?.signal })
      }
    }
    throw new Error(`unexpected request ${method} ${url.pathname}`)
  })
  vi.stubGlobal("fetch", fn)
  return fn
}

// A promise the test resolves by hand, to hold a request open.
export function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}
