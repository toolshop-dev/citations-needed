import { afterEach, describe, expect, it, vi } from "vitest"
import { checkSession } from "@/lib/session"
import { stubApi } from "@/test/fake-api"

afterEach(() => vi.unstubAllGlobals())

describe("issue 75: checkSession maps GET /api/session", () => {
  it("answers signed-in for 200, signed-out for 401 and unavailable for 503", async () => {
    stubApi({ "GET /api/session": () => new Response(JSON.stringify({ status: "ok" }), { status: 200 }) })
    expect(await checkSession()).toBe("signed-in")

    stubApi({ "GET /api/session": () => new Response("", { status: 401 }) })
    expect(await checkSession()).toBe("signed-out")

    stubApi({ "GET /api/session": () => new Response("", { status: 503 }) })
    expect(await checkSession()).toBe("unavailable")
  })

  it("answers unavailable when the network fails, and calls /api/session directly", async () => {
    const fetchMock = stubApi({ "GET /api/session": () => new Response("", { status: 200 }) })
    await checkSession()
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/session")

    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("Failed to fetch")
    }))
    expect(await checkSession()).toBe("unavailable")
  })

  it("answers unavailable for an aborted check, without logging", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new DOMException("aborted", "AbortError")
    }))
    const controller = new AbortController()
    controller.abort()
    expect(await checkSession(controller.signal)).toBe("unavailable")
    expect(errorSpy).not.toHaveBeenCalled()
  })
})
