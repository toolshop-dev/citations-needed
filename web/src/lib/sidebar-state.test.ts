import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SIDEBAR_STORAGE_KEY, readSidebarCollapsed, writeSidebarCollapsed } from "@/lib/sidebar-state"

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe("issue 151: sidebar collapsed state in localStorage", () => {
  it("uses the single key citations-needed.sidebar", () => {
    expect(SIDEBAR_STORAGE_KEY).toBe("citations-needed.sidebar")
  })

  it("reads false when nothing is stored", () => {
    expect(readSidebarCollapsed()).toBe(false)
  })

  it("reads false for an invalid stored value, including 'true' and 'bogus'", () => {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, "true")
    expect(readSidebarCollapsed()).toBe(false)
    localStorage.setItem(SIDEBAR_STORAGE_KEY, "bogus")
    expect(readSidebarCollapsed()).toBe(false)
  })

  it("reads true only for the stored value collapsed, and false for expanded", () => {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, "collapsed")
    expect(readSidebarCollapsed()).toBe(true)
    localStorage.setItem(SIDEBAR_STORAGE_KEY, "expanded")
    expect(readSidebarCollapsed()).toBe(false)
  })

  it("writes collapsed or expanded under the key", () => {
    writeSidebarCollapsed(true)
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe("collapsed")
    writeSidebarCollapsed(false)
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe("expanded")
  })

  it("reads false when localStorage.getItem throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage disabled")
    })
    expect(readSidebarCollapsed()).toBe(false)
  })

  it("does not throw when localStorage.setItem throws", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota exceeded")
    })
    expect(() => writeSidebarCollapsed(true)).not.toThrow()
    expect(() => writeSidebarCollapsed(false)).not.toThrow()
  })
})
