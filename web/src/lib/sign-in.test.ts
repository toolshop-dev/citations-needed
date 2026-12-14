import { afterEach, describe, expect, it, vi } from "vitest"
import { stubApi, json } from "@/test/fake-api"
import { signIn, validEmail } from "@/lib/sign-in"

afterEach(() => vi.unstubAllGlobals())

describe("criterion B: the client-side email check", () => {
  it("accepts a name@host.tld address", () => {
    expect(validEmail("name@example.com")).toBe(true)
  })

  it("rejects text with no @, no dot after the @, or a space", () => {
    for (const value of ["name", "name@example", "name@.com", "@example.com", "a b@example.com", "name@example .com"]) {
      expect(validEmail(value), value).toBe(false)
    }
  })
})

describe("criteria D, E, F, G: the sign-in request and its answers", () => {
  it("posts JSON {email, password} with same-origin credentials and reports ok on 200", async () => {
    const fn = stubApi({ "POST /api/sign-in": () => json({ status: "ok" }) })
    expect(await signIn("name@example.com", "secret")).toEqual({ status: "ok" })
    const [path, init] = fn.mock.calls[0] as unknown as [string, RequestInit]
    expect(path).toBe("/api/sign-in")
    expect(init.method).toBe("POST")
    expect(init.credentials).toBe("same-origin")
    expect(JSON.parse(String(init.body))).toEqual({ email: "name@example.com", password: "secret" })
  })

  it("reports invalid on 401 invalid_credentials", async () => {
    stubApi({ "POST /api/sign-in": () => json({ error: "invalid_credentials" }, 401) })
    expect(await signIn("name@example.com", "wrong")).toEqual({ status: "invalid" })
  })

  it("reports rate_limited with the body's retryAfter", async () => {
    stubApi({ "POST /api/sign-in": () => json({ error: "rate_limited", retryAfter: 30 }, 429) })
    expect(await signIn("name@example.com", "x")).toEqual({ status: "rate_limited", retryAfter: 30 })
  })

  it("reads Retry-After from the header when the body has none", async () => {
    stubApi({
      "POST /api/sign-in": () =>
        new Response(JSON.stringify({ error: "rate_limited", retryAfter: null }), {
          status: 429,
          headers: { "Content-Type": "application/json", "Retry-After": "45" },
        }),
    })
    expect(await signIn("name@example.com", "x")).toEqual({ status: "rate_limited", retryAfter: 45 })
  })

  it("reports rate_limited with a null wait when WorkOS gave none", async () => {
    stubApi({ "POST /api/sign-in": () => json({ error: "rate_limited", retryAfter: null }, 429) })
    expect(await signIn("name@example.com", "x")).toEqual({ status: "rate_limited", retryAfter: null })
  })

  it("reports error on 503, on other statuses, and on a network failure", async () => {
    stubApi({ "POST /api/sign-in": () => json({ error: "unavailable" }, 503) })
    expect(await signIn("name@example.com", "x")).toEqual({ status: "error" })
    stubApi({ "POST /api/sign-in": () => json({ error: "not_permitted" }, 403) })
    expect(await signIn("name@example.com", "x")).toEqual({ status: "error" })
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))))
    expect(await signIn("name@example.com", "x")).toEqual({ status: "error" })
  })
})
