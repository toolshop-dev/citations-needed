import { describe, expect, it } from "vitest"
import { parseRoute } from "@/lib/router"

describe("AC11: the work route", () => {
  it("parses #/works/7 to the work view with that id", () => {
    expect(parseRoute("#/works/7")).toEqual({ name: "work", id: "7" })
  })

  it("treats a missing id and a malformed escape as not found", () => {
    expect(parseRoute("#/works/")).toEqual({ name: "not-found" })
    expect(parseRoute("#/works/%E0%A4%A")).toEqual({ name: "not-found" })
  })
})

describe("AC14: the claim query on an argument", () => {
  it("parses #/arguments/7?claim=12 with the claim id", () => {
    expect(parseRoute("#/arguments/7?claim=12")).toEqual({ name: "argument", id: "7", structure: false, claim: "12" })
  })
})
