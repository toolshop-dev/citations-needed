import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"

// The compact masthead height from the pen (Page Header · Compact, 56px).
const COMPACT_HEIGHT = 56
// The compact title's line box: 24px type with leading-none.
const COMPACT_TITLE_HEIGHT = 24

// True once the window has scrolled past the top. Read on mount, then kept in step by a passive scroll listener.
function useScrolled(): boolean {
  const [scrolled, setScrolled] = useState(() => typeof window !== "undefined" && window.scrollY > 0)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 0)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])
  return scrolled
}

type MastheadProps = {
  title: string
  // The full-size title classes, used at the top of the page.
  size: string
  // Side padding, kept in both states so the title lines up with the page content.
  inset: string
  // Vertical padding and gap. Kept in both states so the inner block keeps its natural height.
  spacing?: string
  breadcrumbs?: ReactNode
  context?: ReactNode
}

type Layout = {
  // The inner block's natural height.
  height: number
  // The title's offset from the top of the inner block.
  titleTop: number
}

// The page masthead: one element that changes its own state with scroll position.
// At the top it shows the breadcrumbs, the full title and the context line. Once the window scrolls it shrinks in place
// to the compact title bar (56px, 24px title) and stays pinned to the top of the viewport.
//
// The inner block keeps its natural height in both states, and the breadcrumbs and context stay in layout (hidden with
// visibility). So its height can be measured while compact, and the masthead gets a bottom margin of the difference
// (natural height minus 56). The page below stays where it was. The state follows scrollY > 0 only, and the margin
// keeps the flow height constant, so the state cannot flip back and forth at the top.
//
// The compact title is centred in 56px by moving the inner block up or down so the title's centre lands on 28px.
export function Masthead({ title, size, inset, spacing = "", breadcrumbs, context }: MastheadProps) {
  const scrolled = useScrolled()
  const contentRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [layout, setLayout] = useState<Layout>({ height: 0, titleTop: 0 })

  // Measured in both states, on every change of state, on resize, and when the inner block resizes (the text can wrap
  // differently, or a web font can load). Without a ResizeObserver (jsdom) only the other two apply.
  useLayoutEffect(() => {
    const measure = () => {
      const block = contentRef.current
      const title = titleRef.current
      if (!block || !title) return
      setLayout({ height: block.offsetHeight, titleTop: title.offsetTop })
    }
    measure()
    window.addEventListener("resize", measure)
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure)
    if (observer && contentRef.current) observer.observe(contentRef.current)
    return () => {
      window.removeEventListener("resize", measure)
      observer?.disconnect()
    }
  }, [scrolled])

  return (
    <header
      data-slot="masthead"
      // Full: the measured height (auto before the first measure). Compact: 56px, with the bottom rule. Both are px
      // values in the browser, so the height transition runs between them.
      style={{
        height: scrolled ? COMPACT_HEIGHT : layout.height || undefined,
        marginBottom: scrolled ? Math.max(layout.height - COMPACT_HEIGHT, 0) : 0,
      }}
      className={`sticky top-0 z-20 overflow-hidden bg-parchment-paper transition-[height,margin-bottom] duration-200 motion-reduce:transition-none ${
        scrolled ? "h-14 border-b border-parchment-rule" : ""
      }`}
    >
      <div
        ref={contentRef}
        style={{
          top: scrolled ? COMPACT_HEIGHT / 2 - (layout.titleTop + COMPACT_TITLE_HEIGHT / 2) : undefined,
        }}
        className={`relative flex flex-col justify-center transition-[top] duration-200 motion-reduce:transition-none ${inset} ${spacing} ${
          scrolled ? "" : "border-b border-parchment-rule"
        }`}
      >
        {breadcrumbs ? (
          <div aria-hidden={scrolled || undefined} className={scrolled ? "invisible" : undefined}>
            {breadcrumbs}
          </div>
        ) : null}
        <h1
          ref={titleRef}
          className={`font-heading text-parchment-ink transition-[font-size] duration-200 motion-reduce:transition-none ${
            scrolled ? "text-[24px] font-medium leading-none" : size
          }`}
        >
          {title}
        </h1>
        {context ? (
          <div aria-hidden={scrolled || undefined} className={scrolled ? "invisible" : undefined}>
            {context}
          </div>
        ) : null}
      </div>
    </header>
  )
}
