import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiError, confirmPasswordReset, findReading, listArguments, onUnauthorized, requestPasswordReset, signOut, structureArgument } from "@/lib/api"
import { json, stubApi } from "@/test/fake-api"

afterEach(() => vi.unstubAllGlobals())

const CLAIM = { id: "1", text: "Coffee improves focus.", evidence: "source", note: "", recency: "either" }

describe("structureArgument (B1)", () => {
  it("requests the structure route with ?bypassCache=true when the cache is bypassed, and returns the claims and the stage source", async () => {
    const fetchMock = stubApi({
      "POST /api/arguments/:id/structure": () => json({ claims: [CLAIM], stage: { cached: false, calledAt: "2026-12-08T10:00:00.000Z" } }),
    })

    const result = await structureArgument("7", { bypassCache: true })

    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/arguments/7/structure?bypassCache=true")
    expect(result.claims).toEqual([CLAIM])
    expect(result.stage).toEqual({ cached: false, calledAt: "2026-12-08T10:00:00.000Z" })
  })

  it("requests the plain structure route when the cache is not bypassed", async () => {
    const fetchMock = stubApi({
      "POST /api/arguments/:id/structure": () => json({ claims: [], stage: { cached: true, calledAt: "2026-12-08T10:00:00.000Z" } }),
    })

    await structureArgument("7")

    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/arguments/7/structure")
  })
})

describe("a failed request (criterion 10)", () => {
  it("throws ApiError with the status, the server's message and the requestId from the body", async () => {
    stubApi({ "POST /api/claims/:id/reading": () => json({ error: "the reading stage failed", requestId: "req-9" }, 502) })
    vi.spyOn(console, "error").mockImplementation(() => {})

    const error = await findReading("3").catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(502)
    expect((error as ApiError).serverMessage).toBe("the reading stage failed")
    expect((error as ApiError).requestId).toBe("req-9")
  })

  it("takes the requestId from the X-Request-Id header when the body has none", async () => {
    stubApi({
      "POST /api/claims/:id/reading": () =>
        new Response("<html>gateway</html>", { status: 503, headers: { "X-Request-Id": "hdr-7" } }),
    })
    vi.spyOn(console, "error").mockImplementation(() => {})

    const error = (await findReading("3").catch((e: unknown) => e)) as ApiError

    expect(error.requestId).toBe("hdr-7")
    expect(error.serverMessage).toBeUndefined()
  })

  it("logs once, with the path, the status, the server's message and the request ID", async () => {
    stubApi({ "POST /api/claims/:id/reading": () => json({ error: "the reading stage failed", requestId: "req-9" }, 502) })
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})

    await findReading("3").catch(() => undefined)

    expect(spy).toHaveBeenCalledTimes(1)
    const line = String(spy.mock.calls[0][0])
    expect(line).toContain("/api/claims/3/reading")
    expect(line).toContain("502")
    expect(line).toContain("the reading stage failed")
    expect(line).toContain("req-9")
  })

  it("logs at most 200 characters of a body", async () => {
    stubApi({ "POST /api/claims/:id/reading": () => new Response("y".repeat(500), { status: 500 }) })
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})

    await findReading("3").catch(() => undefined)

    const line = String(spy.mock.calls[0][0])
    expect(line).toContain("y".repeat(200))
    expect(line).not.toContain("y".repeat(201))
  })

  it("a network failure logs the path and the error name only", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("Failed to fetch secret-host.example")
    }))
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})

    const error = await findReading("3").catch((e: unknown) => e)

    expect(error).toBeInstanceOf(TypeError)
    expect(spy).toHaveBeenCalledTimes(1)
    const line = String(spy.mock.calls[0][0])
    expect(line).toContain("/api/claims/3/reading")
    expect(line).toContain("TypeError")
    expect(line).not.toContain("secret-host")
  })
})

describe("AC16: signOut", () => {
  it("sends POST /logout with redirect manual and resolves on the opaque redirect", async () => {
    const fetchMock = vi.fn(async () => ({ type: "opaqueredirect", ok: false, status: 0 }) as unknown as Response)
    vi.stubGlobal("fetch", fetchMock)

    await expect(signOut()).resolves.toBeUndefined()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [path, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(path).toBe("/logout")
    expect(init.method).toBe("POST")
    expect(init.redirect).toBe("manual")
  })

  it("rejects on an HTTP 500 answer from POST /logout", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("boom", { status: 500 })))
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})

    await expect(signOut()).rejects.toBeInstanceOf(ApiError)
    spy.mockRestore()
  })

  it("rejects when the network fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("Failed to fetch")
    }))
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})

    await expect(signOut()).rejects.toBeInstanceOf(TypeError)
    spy.mockRestore()
  })
})

describe("issue 75: onUnauthorized (a 401 from an app call)", () => {
  it("calls every listener on a 401, then still throws ApiError with status 401", async () => {
    stubApi({ "GET /api/arguments": () => json({ error: "no session" }, 401) })
    vi.spyOn(console, "error").mockImplementation(() => {})
    const first = vi.fn()
    const second = vi.fn()
    const offFirst = onUnauthorized(first)
    const offSecond = onUnauthorized(second)

    const error = await listArguments().catch((e: unknown) => e)

    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(401)
    offFirst()
    offSecond()
  })

  it("does not call a listener after it has unsubscribed, and does not call one on other failures", async () => {
    stubApi({ "GET /api/arguments": () => json({ error: "boom" }, 500) })
    vi.spyOn(console, "error").mockImplementation(() => {})
    const listener = vi.fn()
    const off = onUnauthorized(listener)

    await listArguments().catch(() => {})
    expect(listener).not.toHaveBeenCalled()

    off()
    stubApi({ "GET /api/arguments": () => json({ error: "no session" }, 401) })
    await listArguments().catch(() => {})
    expect(listener).not.toHaveBeenCalled()
    })
  })

describe("password reset (criteria 1, 3 and 5)", () => {
  it("requestPasswordReset posts the email to the reset route and resolves on 200", async () => {
    const fetchMock = stubApi({ "POST /api/password-reset": () => json({ status: "ok" }) })

    await requestPasswordReset("owner@example.test")

    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toBe("/api/password-reset")
    expect(init?.method).toBe("POST")
    expect(JSON.parse(String(init?.body))).toEqual({ email: "owner@example.test" })
  })

  it("requestPasswordReset throws ApiError with 429 and the server's error word", async () => {
    stubApi({ "POST /api/password-reset": () => json({ error: "rate_limited", retryAfter: 30 }, 429) })
    vi.spyOn(console, "error").mockImplementation(() => {})

    const error = (await requestPasswordReset("owner@example.test").catch((e: unknown) => e)) as ApiError

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(429)
    expect(error.serverMessage).toBe("rate_limited")
  })

  it("confirmPasswordReset posts the token and the new password, and resolves on 200", async () => {
    const fetchMock = stubApi({ "POST /api/password-reset/confirm": () => json({ status: "ok" }) })

    await confirmPasswordReset("tok_1", "correct-horse-battery-staple-9Q")

    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toBe("/api/password-reset/confirm")
    expect(JSON.parse(String(init?.body))).toEqual({ token: "tok_1", newPassword: "correct-horse-battery-staple-9Q" })
  })

  it("confirmPasswordReset throws ApiError with the server's expired_or_used_link word", async () => {
    stubApi({ "POST /api/password-reset/confirm": () => json({ error: "expired_or_used_link" }, 400) })
    vi.spyOn(console, "error").mockImplementation(() => {})

    const error = (await confirmPasswordReset("tok_1", "x").catch((e: unknown) => e)) as ApiError

    expect(error.status).toBe(400)
    expect(error.serverMessage).toBe("expired_or_used_link")
  })
})
