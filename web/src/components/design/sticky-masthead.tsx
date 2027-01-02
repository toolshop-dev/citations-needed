import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"

// The compact masthead height from the pen (Page Header · Compact, 56px).
const COMPACT_HEIGHT = 56
// The expansion duration. Matches the duration-200 classes on the masthead, the title and the text group.
const EXPAND_MS = 200
// Cutting the title with overflow hidden clips its descenders at a tight line height (1.12 compact, 1.08 full). Both cuts get
// 0.1em of padding, with a matching negative margin, so the layout does not change.
const DESCENDER_ROOM: CSSProperties = { padding: "0.1em 0", margin: "-0.1em 0" }

// Reduced motion: no hold and no fade delay. jsdom has no matchMedia, so the check is guarded.
const prefersReducedMotion = () =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches

type MastheadProps = {
  // A string, or a node such as the work's title as a link.
  title: ReactNode
  // The full-size title classes, used at the top of the page.
  size: string
  // Side padding, kept in both states so the title lines up with the page content.
  inset: string
  // Vertical padding and gap. Kept in both states so the inner block keeps its natural height.
  spacing?: string
  breadcrumbs?: ReactNode
  context?: ReactNode
  // Cuts the full-size title to this many lines, with an ellipsis, so a very long title cannot fill the sticky header.
  titleLines?: number
  // Reports whether the full-size title is cut by titleLines, so the page can show the rest in its content.
  onTitleClampChange?: (clamped: boolean) => void
}

type Layout = {
  // The inner block's natural height.
  height: number
  // The title's full line box height. Kept while compact by a min-height on the title, so a larger natural height shows.
  titleHeight: number
  // The title's offset from the top of the inner block.
  titleTop: number
}

// The page masthead: one element that changes its own state with scroll position.
// At the top it shows the breadcrumbs, the full title and the context line. Once the window has scrolled the full
// masthead's height it shrinks in place to the compact title bar (56px, 24px title) and stays pinned to the top.
//
// The compact state keeps the full layout: the breadcrumbs and context stay in layout (hidden with opacity-0 and
// invisible), and the title keeps its full line box as a min-height (centred, so the 24px text sits in the middle, and
// a larger natural height still shows). So the inner block has the same natural height in both states, and the masthead gets a bottom margin of the
// difference (natural height minus 56). The page below stays where it was.
//
// The threshold is the full height, measured from the block. The compact state keeps that height, so the threshold does
// not change with the state, and there is no hysteresis: the flow height is constant, so scrolling across the threshold
// cannot make the state flip.
//
// Expanding: the masthead grows back first, and the title keeps its compact box for the same EXPAND_MS, so the block does
// not shrink while the title grows. The text group fades in after that delay, once the masthead has its full height.
export function Masthead({ title, size, inset, spacing = "", breadcrumbs, context, titleLines, onTitleClampChange }: MastheadProps) {
  // Starts full even when the page is already scrolled, so the full heights are measured before the first paint.
  const [scrolled, setScrolled] = useState(false)
  // True for EXPAND_MS after the masthead leaves the compact state, so the title keeps its compact box while it grows.
  const [holding, setHolding] = useState(false)
  const scrolledRef = useRef(false)
  const holdTimer = useRef<number | undefined>(undefined)
  // Mirrors holding for the measure callback, which runs before the state has rendered.
  const holdingRef = useRef(false)
  const contentRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [layout, setLayout] = useState<Layout>({ height: 0, titleHeight: 0, titleTop: 0 })
  // null until the first measurement, so a new masthead always reports its state, even when it is not clamped.
  const clampedRef = useRef<boolean | null>(null)
  const onClampRef = useRef(onTitleClampChange)
  useLayoutEffect(() => {
    onClampRef.current = onTitleClampChange
  }, [onTitleClampChange])

  // Reads the block and the title as they are rendered now and returns the block's height. While compact the title is
  // at least its full height (the min-height pin), and grows past it if its natural height grows.
  const measure = useCallback((): number => {
    const block = contentRef.current
    const title = titleRef.current
    if (!block || !title) return 0
    const next = { height: block.offsetHeight, titleHeight: title.offsetHeight, titleTop: title.offsetTop }
    setLayout((prev) =>
      prev.height === next.height && prev.titleHeight === next.titleHeight && prev.titleTop === next.titleTop ? prev : next,
    )
    // The title is cut when its clamped box is shorter than its text. Only the full state is measured: the compact title is
    // one truncated line, and a change there would change the page content while the user scrolls.
    // Not measured during the expand hold: the title's font size is still animating then, so the read would be wrong.
    if (titleLines !== undefined && !scrolledRef.current && !holdingRef.current) {
      // Glyphs can overhang a line box by a few pixels, so a cut needs more than half a line of overflow. A cut always
      // removes at least one whole line.
      const span = title.firstElementChild
      const lineHeight = span instanceof HTMLElement ? parseFloat(getComputedStyle(span).lineHeight) : NaN
      const halfLine = Number.isFinite(lineHeight) ? lineHeight / 2 : 8
      const clamped = span instanceof HTMLElement && span.scrollHeight - span.clientHeight > halfLine
      if (clamped !== clampedRef.current) {
        clampedRef.current = clamped
        onClampRef.current?.(clamped)
      }
    }
    return next.height
  }, [titleLines])

  // Measured again once the state has switched and once the hold ends, so the clamp is read from the DOM as it is now.
  useLayoutEffect(() => {
    measure()
  }, [scrolled, holding, measure])

  // The title's font size animates between the compact and full states. The clamp is read at the size the animation ends
  // at, so the title is measured again when its transition ends (the measure at the switch reads an in-between size).
  useLayoutEffect(() => {
    const title = titleRef.current
    if (!title) return
    title.addEventListener("transitionend", measure)
    return () => title.removeEventListener("transitionend", measure)
  }, [measure])

  // On each scroll event, measure first, then switch state at the full height. On mount the masthead is measured in its
  // full state, then switches to compact if the page is already scrolled past that height.
  useLayoutEffect(() => {
    const onScroll = () => {
      const full = measure()
      const y = window.scrollY
      const next = y > 0 && y >= full
      if (scrolledRef.current && !next && !prefersReducedMotion()) {
        window.clearTimeout(holdTimer.current)
        holdingRef.current = true
        setHolding(true)
        holdTimer.current = window.setTimeout(() => {
          holdingRef.current = false
          setHolding(false)
        }, EXPAND_MS)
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

  // The breadcrumbs and context. Compact, and for the EXPAND_MS hold after expanding, they are invisible and hidden from
  // assistive tech, so they cannot be tabbed to while transparent. Compact: instant, no transition. Once the hold ends
  // they fade in. Reduced motion: there is no hold, so they switch at once with no transition.
  const textHidden = scrolled || holding
  const textGroup = textHidden
    ? "invisible opacity-0 transition-none motion-reduce:transition-none motion-reduce:delay-0"
    : "opacity-100 transition-opacity duration-200 motion-reduce:transition-none motion-reduce:delay-0"

  // The title keeps its compact box (a min-height pin) while compact and while holding after the expansion starts.
  const pinTitle = textHidden && layout.titleHeight > 0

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
        // Numeric in both states (0 in full), so the transition interpolates between the two px values.
        style={{
          top: scrolled ? COMPACT_HEIGHT / 2 - (layout.titleTop + layout.titleHeight / 2) : 0,
        }}
        className={`relative flex flex-col justify-center transition-[top] duration-200 motion-reduce:transition-none ${inset} ${spacing} ${
          scrolled ? "" : "border-b border-parchment-rule"
        }`}
      >
        {breadcrumbs ? (
          <div aria-hidden={textHidden || undefined} className={textGroup}>
            {breadcrumbs}
          </div>
        ) : null}
        <h1
          ref={titleRef}
          style={pinTitle ? { minHeight: layout.titleHeight } : undefined}
          className={`font-heading flex items-center text-parchment-ink transition-[font-size] duration-200 motion-reduce:transition-none ${
            scrolled ? "text-[24px] font-medium leading-[1.12]" : size
          }`}
        >
          {/* Compact: one line, cut with an ellipsis, so the title cannot show a cut-through window of wrapped lines. Full: the
              title wraps, and a long unbroken word (a URL, say) breaks rather than being clipped. */}
          <span
            className={scrolled ? "min-w-0 truncate" : "min-w-0 break-words"}
            // Both cuts need overflow hidden, which clips the descenders below the line box (see DESCENDER_ROOM). The bottom
            // padding must stay small: about 0.12em or more lets the tops of the next (hidden) line show in the full clamp.
            style={
              scrolled
                ? DESCENDER_ROOM
                : titleLines
                  ? { ...DESCENDER_ROOM, display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: titleLines, overflow: "hidden" }
                  : undefined
            }
          >
            {title}
          </span>
        </h1>
        {context ? (
          <div aria-hidden={textHidden || undefined} className={textGroup}>
            {context}
          </div>
        ) : null}
      </div>
    </header>
  )
}
