import { afterEach, describe, expect, it, vi } from "vitest"

// Import the real module fresh each time: the flag is computed once, at import.
async function loadFlag(): Promise<boolean> {
  vi.resetModules()
  const mod = await import("@/lib/debug")
  return mod.SHOW_DEBUG_SOURCES
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe("SHOW_DEBUG_SOURCES", () => {
  it("is off by default when VITE_DEBUG_SOURCES is unset", async () => {
    vi.stubEnv("DEV", true)
    vi.stubEnv("VITE_DEBUG_SOURCES", undefined)
    expect(await loadFlag()).toBe(false)
  })

  it("is off in a production build even when VITE_DEBUG_SOURCES is true", async () => {
    vi.stubEnv("DEV", false)
    vi.stubEnv("VITE_DEBUG_SOURCES", "true")
    expect(await loadFlag()).toBe(false)
  })

  it("is on in vite dev when VITE_DEBUG_SOURCES is true", async () => {
    vi.stubEnv("DEV", true)
    vi.stubEnv("VITE_DEBUG_SOURCES", "true")
    expect(await loadFlag()).toBe(true)
  })

  it("is off in dev for any other value", async () => {
    vi.stubEnv("DEV", true)
    vi.stubEnv("VITE_DEBUG_SOURCES", "1")
    expect(await loadFlag()).toBe(false)
  })
})
