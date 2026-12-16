import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react"

// The compact masthead height from the pen (Page Header · Compact, 56px).
const COMPACT_HEIGHT = 56
// The expansion duration. Matches the duration-200 classes on the masthead, the title and the text group.
const EXPAND_MS = 200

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
// At the top it shows the breadcrumbs, the full title and the context line. Once the window has scrolled the full
// masthead's height it shrinks in place to the compact title bar (56px, 24px title) and stays pinned to the top.
//
// The compact state keeps the full layout: the breadcrumbs and context stay in layout (hidden with opacity-0 and
// invisible), and the title keeps its full line box as an explicit height (centred, so the 24px text sits in the
// middle). So the inner block has the same natural height in both states, and the masthead gets a bottom margin of the
// difference (natural height minus 56). The page below stays where it was.
//
// The threshold is the full height, measured from the block. The compact state keeps that height, so the threshold does
// not change with the state, and there is no hysteresis: the flow height is constant, so scrolling across the threshold
// cannot make the state flip.
//
// Expanding: the masthead grows back first, and the title keeps its compact box for the same EXPAND_MS, so the block does
// not shrink while the title grows. The text group fades in after that delay, once the masthead has its full height.
export function Masthead({ title, size, inset, spacing = "", breadcrumbs, context }: MastheadProps) {
  // Starts full even when the page is already scrolled, so the full heights are measured before the first paint.
  const [scrolled, setScrolled] = useState(false)
  // True for EXPAND_MS after the masthead leaves the compact state, so the title keeps its compact box while it grows.
  const [holding, setHolding] = useState(false)
  const scrolledRef = useRef(false)
  const holdTimer = useRef<number | undefined>(undefined)
  const contentRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [layout, setLayout] = useState<Layout>({ height: 0, titleHeight: 0, titleTop: 0 })

  // Reads the block and the title as they are rendered now and returns the block's height. While full these are the
  // full sizes. While compact the title's height is its explicit full height, so the block reads the same as at the top.
  const measure = useCallback((): number => {
    const block = contentRef.current
    const title = titleRef.current
    if (!block || !title) return 0
    const next = { height: block.offsetHeight, titleHeight: title.offsetHeight, titleTop: title.offsetTop }
    setLayout((prev) =>
      prev.height === next.height && prev.titleHeight === next.titleHeight && prev.titleTop === next.titleTop ? prev : next,
    )
    return next.height
  }, [])

  // On each scroll event, measure first, then switch state at the full height. On mount the masthead is measured in its
  // full state, then switches to compact if the page is already scrolled past that height.
  useLayoutEffect(() => {
    const onScroll = () => {
      const full = measure()
      const y = window.scrollY
      const next = y > 0 && y >= full
      if (scrolledRef.current && !next) {
        window.clearTimeout(holdTimer.current)
        setHolding(true)
        holdTimer.current = window.setTimeout(() => setHolding(false), EXPAND_MS)
      }
      scrolledRef.current = next
      setScrolled(next)
    }
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      window.removeEventListener("scroll", onScroll)
      window.clearTimeout(holdTimer.current)
    }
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

  // The breadcrumbs and context. Compact: instant, no transition, so the text goes at once. Full: fades in after the
  // masthead has expanded (the delay). Reduced motion: no transition and no delay.
  const textGroup = scrolled
    ? "invisible opacity-0 transition-none motion-reduce:transition-none motion-reduce:delay-0"
    : "opacity-100 transition-opacity duration-200 delay-200 motion-reduce:transition-none motion-reduce:delay-0"

  // The title keeps its explicit compact box while compact and while holding after the expansion starts.
  const pinTitle = (scrolled || holding) && layout.titleHeight > 0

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
          <div aria-hidden={scrolled || undefined} className={textGroup}>
            {breadcrumbs}
          </div>
        ) : null}
        <h1
          ref={titleRef}
          style={pinTitle ? { height: layout.titleHeight } : undefined}
          className={`font-heading flex items-center text-parchment-ink transition-[font-size] duration-200 motion-reduce:transition-none ${
            scrolled ? "text-[24px] font-medium leading-none" : size
          }`}
        >
          {title}
        </h1>
        {context ? (
          <div aria-hidden={scrolled || undefined} className={textGroup}>
            {context}
          </div>
        ) : null}
      </div>
    </header>
  )
}
