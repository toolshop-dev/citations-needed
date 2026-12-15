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

describe("AC17: the signed-out route", () => {
  it("parses #/signed-out to the signed-out route", () => {
    expect(parseRoute("#/signed-out")).toEqual({ name: "signed-out" })
  })
})

describe("issue 75: the auth routes", () => {
  it("parses the session-expired, account-unavailable and service-unavailable hashes to their own routes", () => {
    expect(parseRoute("#/session-expired")).toEqual({ name: "session-expired" })
    expect(parseRoute("#/account-unavailable")).toEqual({ name: "account-unavailable" })
    expect(parseRoute("#/service-unavailable")).toEqual({ name: "service-unavailable" })
  })
})

describe("criterion H: the login route", () => {
  it("parses #/login to the login route", () => {
    expect(parseRoute("#/login")).toEqual({ name: "login" })
  })

  it("leaves #/login/extra as not-found", () => {
    expect(parseRoute("#/login/extra")).toEqual({ name: "not-found" })
  })
})

describe("issue 128: the Arguments home, list and form redirect routes", () => {
  it("parses #/new-argument to the new-argument route", () => {
    expect(parseRoute("#/new-argument")).toEqual({ name: "new-argument" })
  })

  it("parses #/arguments/new to the new-argument route", () => {
    expect(parseRoute("#/arguments/new")).toEqual({ name: "new-argument" })
  })

  it("parses #/arguments/all to the all-arguments list route, not an argument with id all", () => {
    expect(parseRoute("#/arguments/all")).toEqual({ name: "all-arguments" })
  })
})
