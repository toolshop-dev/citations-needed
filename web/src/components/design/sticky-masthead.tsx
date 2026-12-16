import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react"

// The compact masthead height from the pen (Page Header · Compact, 56px).
const COMPACT_HEIGHT = 56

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
  // The title's full line box height. Kept while compact by an explicit height on the title.
  titleHeight: number
  // The title's offset from the top of the inner block.
  titleTop: number
}

// The page masthead: one element that changes its own state with scroll position.
// At the top it shows the breadcrumbs, the full title and the context line. Once the window scrolls it shrinks in place
// to the compact title bar (56px, 24px title) and stays pinned to the top of the viewport.
//
// The compact state keeps the full layout: the breadcrumbs and context stay in layout (hidden with visibility), and the
// title keeps its full line box as an explicit height (centred, so the 24px text sits in the middle). So the inner block
// has the same natural height in both states, and the masthead gets a bottom margin of the difference (natural height
// minus 56). The page below stays where it was. The state follows scrollY > 0 only, and the margin keeps the flow height
// constant, so the state cannot flip back and forth at the top.
//
// The compact title is centred in 56px by moving the inner block up or down so the title's centre lands on 28px.
export function Masthead({ title, size, inset, spacing = "", breadcrumbs, context }: MastheadProps) {
  // Starts full even when the page is already scrolled, so the full heights are measured before the first paint.
  const [scrolled, setScrolled] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [layout, setLayout] = useState<Layout>({ height: 0, titleHeight: 0, titleTop: 0 })

  // Reads the block and the title as they are rendered now. While full these are the full sizes. While compact the
  // title's height is its explicit full height, so the block reads the same as it did at the top.
  const measure = useCallback(() => {
    const block = contentRef.current
    const title = titleRef.current
    if (!block || !title) return
    const next = { height: block.offsetHeight, titleHeight: title.offsetHeight, titleTop: title.offsetTop }
    setLayout((prev) =>
      prev.height === next.height && prev.titleHeight === next.titleHeight && prev.titleTop === next.titleTop ? prev : next,
    )
  }, [])

  // On each scroll event, measure first (the DOM still shows the state being left), then switch state. On mount the
  // masthead is measured in its full state, then switches to compact if the page is already scrolled.
  useLayoutEffect(() => {
    const onScroll = () => {
      measure()
      setScrolled(window.scrollY > 0)
    }
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [measure])

  // Measured on resize, and when the inner block resizes (the text can wrap differently, or a web font can load). This
  // runs in both states. Without a ResizeObserver (jsdom) only the resize listener applies.
  useLayoutEffect(() => {
    window.addEventListener("resize", measure)
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure)
    if (observer && contentRef.current) observer.observe(contentRef.current)
    return () => {
      window.removeEventListener("resize", measure)
      observer?.disconnect()
    }
  }, [measure])

  return (
    <header
      data-slot="masthead"
      // Full: the measured height (auto before the first measure). Compact: 56px, with the bottom rule, and the margin
      // that makes up the difference. Both are px values in the browser, so the height transition runs between them.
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
          top: scrolled ? COMPACT_HEIGHT / 2 - (layout.titleTop + layout.titleHeight / 2) : undefined,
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
          style={scrolled && layout.titleHeight ? { height: layout.titleHeight } : undefined}
          className={`font-heading text-parchment-ink transition-[font-size] duration-200 motion-reduce:transition-none ${
            scrolled ? "flex items-center text-[24px] font-medium leading-none" : size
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
