import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"
import path from "node:path"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { BrandLockup, BrandMark } from "@/components/design/logo"

afterEach(() => cleanup())

const WEB = `${process.cwd()}/`
const LOGO_DIR = `${WEB}src/assets/logo`

const svgSize = (file: string) => {
  const text = readFileSync(`${LOGO_DIR}/${file}`, "utf8")
  const m = text.match(/<svg[^>]*\swidth="(\d+)" height="(\d+)"/)
  return m ? [Number(m[1]), Number(m[2])] : null
}

// Vite serves files under 4 KB as data URLs, so the src is either the asset path or the file's own markup.
const servesFile = (src: string | null, file: string) => {
  if (!src) return false
  if (src.includes(file)) return true
  const d = readFileSync(`${LOGO_DIR}/${file}`, "utf8").match(/ d="([^"]+)"/)?.[1] ?? ""
  return d.length > 0 && decodeURIComponent(src).includes(d)
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

describe("criterion 1: exported SVG files", () => {
  it("has the five marks at 16, 20, 24, 32 and 48 px", () => {
    const marks: Record<string, number> = { "ApO5u.svg": 16, "lawcH.svg": 20, "y9ntD0.svg": 24, "w3ucc.svg": 32, "GZcAP.svg": 48 }
    for (const [file, px] of Object.entries(marks)) {
      expect(svgSize(file), file).toEqual([px, px])
    }
  })

  it("has the three lockups: compact 199x32, standard 265x43, display 398x64", () => {
    expect(svgSize("OlrYT.svg")).toEqual([199, 32])
    expect(svgSize("C7qpIk.svg")).toEqual([265, 43])
    expect(svgSize("fNjGe.svg")).toEqual([398, 64])
  })

  it("keeps the lettering as outlined paths, with no text element or font reference", () => {
    for (const file of ["OlrYT.svg", "C7qpIk.svg", "fNjGe.svg"]) {
      const text = readFileSync(`${LOGO_DIR}/${file}`, "utf8")
      expect(text, file).not.toContain("<text")
      expect(text, file).not.toMatch(/font-family|@font-face|Source Serif/i)
    }
  })
})

describe("criterion 2: BrandMark and BrandLockup render the exported SVGs", () => {
  it.each([
    [16, "ApO5u"],
    [20, "lawcH"],
    [24, "y9ntD0"],
    [32, "w3ucc"],
    [48, "GZcAP"],
  ] as const)("BrandMark size %i uses %s.svg with alt text", (size, name) => {
    render(<BrandMark size={size} />)
    const img = screen.getByRole("img", { name: "Citations Needed mark" })
    expect(img.tagName).toBe("IMG")
    expect(servesFile(img.getAttribute("src"), `${name}.svg`)).toBe(true)
    expect(img.getAttribute("width")).toBe(String(size))
    expect(img.getAttribute("height")).toBe(String(size))
  })

  it.each([
    ["compact", "OlrYT", 199, 32],
    ["standard", "C7qpIk", 265, 43],
    ["display", "fNjGe", 398, 64],
  ] as const)("BrandLockup %s uses %s.svg with alt text", (variant, name, width, height) => {
    render(<BrandLockup variant={variant} />)
    const img = screen.getByRole("img", { name: "Citations Needed" })
    expect(img.tagName).toBe("IMG")
    expect(servesFile(img.getAttribute("src"), `${name}.svg`)).toBe(true)
    expect(img.getAttribute("width")).toBe(String(width))
    expect(img.getAttribute("height")).toBe(String(height))
  })
})

describe("criterion 6: the wordmark does not depend on the web font", () => {
  it("lockups carry no font class and no live text node", () => {
    const { container } = render(<BrandLockup variant="standard" />)
    const root = container.firstElementChild as HTMLElement
    expect(container.querySelectorAll("[class*='font-']")).toHaveLength(0)
    expect(root.className).not.toMatch(/font-/)
    expect(container.textContent).toBe("")
  })

  it("defines a --font-wordmark token and requests Source Serif 4 in index.html and the Storybook preview", () => {
    expect(readFileSync(`${WEB}src/index.css`, "utf8")).toMatch(/--font-wordmark:\s*"Source Serif 4"/)
    expect(readFileSync(`${WEB}index.html`, "utf8")).toMatch(/family=Source\+Serif\+4/)
    expect(readFileSync(`${WEB}.storybook/preview.tsx`, "utf8")).toMatch(/Source\+Serif\+4/)
  })

  it("keeps the Newsreader request in index.html and the Storybook preview", () => {
    expect(readFileSync(`${WEB}index.html`, "utf8")).toContain("family=Newsreader")
    expect(readFileSync(`${WEB}.storybook/preview.tsx`, "utf8")).toContain("Newsreader")
  })
})

describe("criterion 4: the book icon is gone from web/src", () => {
  it("no source file under web/src mentions BookOpen", () => {
    const hits = walk(`${WEB}src`)
      .filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith("logo.test.tsx"))
      .filter((f) => readFileSync(f, "utf8").includes("BookOpen"))
      .map((f) => path.relative(WEB, f))
    expect(hits).toEqual([])
  })
})

describe("criterion 8: logo stories", () => {
  it("has logo.stories.tsx showing each lockup and each mark size", () => {
    const file = `${WEB}src/components/design/logo.stories.tsx`
    expect(existsSync(file)).toBe(true)
    const text = readFileSync(file, "utf8")
    for (const v of ["compact", "standard", "display"]) expect(text).toContain(v)
    for (const size of [16, 20, 24, 32, 48]) expect(text).toMatch(new RegExp(`\\b${size}\\b`))
  })
})
