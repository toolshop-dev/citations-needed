import { describe, expect, it } from "vitest"
import { guardTarget } from "@/lib/session-guard"
import type { Route } from "@/lib/router"
import type { SessionStatus } from "@/lib/session"

const protectedRoutes: Route[] = [
  { name: "arguments" },
  { name: "new-argument" },
  { name: "all-arguments" },
  { name: "argument", id: "7", structure: false },
  { name: "bookmarks", id: null },
  { name: "work", id: "3" },
  { name: "settings" },
  { name: "not-found" },
]
const publicRoutes: Route[] = [
  { name: "design" },
  { name: "signed-out" },
  { name: "session-expired" },
  { name: "account-unavailable" },
]
const statuses: SessionStatus[] = ["signed-in", "signed-out", "unavailable"]

describe("issue 75: guardTarget", () => {
  it.each(protectedRoutes.flatMap((route) => statuses.map((status) => [route.name, status, route] as const)))(
    "%s with status %s",
    (_name, status, route) => {
      const expected = status === "signed-out" ? "/login" : status === "unavailable" ? "/service-unavailable" : null
      expect(guardTarget(route, status)).toBe(expected)
    },
  )

  it.each(publicRoutes.flatMap((route) => statuses.map((status) => [route.name, status, route] as const)))(
    "%s with status %s is never redirected",
    (_name, status, route) => {
      expect(guardTarget(route, status)).toBeNull()
    },
  )

  it("sends a signed-in user from sign-in to arguments, and an unavailable check to service-unavailable", () => {
    expect(guardTarget({ name: "login" }, "signed-in")).toBe("/arguments")
    expect(guardTarget({ name: "login" }, "unavailable")).toBe("/service-unavailable")
    expect(guardTarget({ name: "login" }, "signed-out")).toBeNull()
  })

  it("sends service-unavailable to arguments when signed in, to sign-in when signed out, and stays otherwise", () => {
    expect(guardTarget({ name: "service-unavailable" }, "signed-in")).toBe("/arguments")
    expect(guardTarget({ name: "service-unavailable" }, "signed-out")).toBe("/login")
    expect(guardTarget({ name: "service-unavailable" }, "unavailable")).toBeNull()
  })
})
