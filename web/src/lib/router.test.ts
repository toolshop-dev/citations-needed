import { describe, expect, it } from "vitest"
import { parseRoute } from "@/lib/router"

describe("AC10: routes", () => {
  it("parses #/settings to the settings route", () => {
    expect(parseRoute("#/settings")).toEqual({ name: "settings" })
  })

  it("parses #/bookmarks/:id to the bookmarks route with that id", () => {
    expect(parseRoute("#/bookmarks/7")).toEqual({ name: "bookmarks", id: "7" })
  })

  it("leaves other unknown paths as not-found", () => {
    expect(parseRoute("#/settings/extra")).toEqual({ name: "not-found" })
  })
})
