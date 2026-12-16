import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"

// The compact masthead height from the pen (Page Header · Compact, 56px).
const COMPACT_HEIGHT = 56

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
  // Vertical padding and gap in the full state. The compact state has none: it is centred in 56px.
  spacing?: string
  breadcrumbs?: ReactNode
  context?: ReactNode
}

// The page masthead: one element that changes its own state with scroll position.
// At the top it shows the breadcrumbs, the full title and the context line. Once the window scrolls it shrinks in place
// to the compact title bar (56px, 24px title) and stays pinned to the top of the viewport.
//
// It must not move the content below. The full height is measured while the masthead is full. Once compact, the
// masthead gets a bottom margin of the difference, so it still takes the full height in the flow. The page below
// stays where it was, and scrolling does not change the document's height. The state follows scrollY > 0 only, and the
// layout it changes does not move scrollY, so the state cannot flip back and forth at the top.
export function Masthead({ title, size, inset, spacing = "", breadcrumbs, context }: MastheadProps) {
  const scrolled = useScrolled()
  const contentRef = useRef<HTMLDivElement>(null)
  const [fullHeight, setFullHeight] = useState(0)

  // Measured from the inner block, which has no fixed height while the masthead is full. Re-measured on resize,
  // because the text can wrap differently at another width.
  useLayoutEffect(() => {
    if (scrolled) return
    const measure = () => setFullHeight(contentRef.current?.offsetHeight ?? 0)
    measure()
    window.addEventListener("resize", measure)
    return () => window.removeEventListener("resize", measure)
  }, [scrolled])

  return (
    <header
      data-slot="masthead"
      // Full: the measured height (auto before the first measure). Compact: the 56px class. Both are px values in the
      // browser, so the height transition runs between them.
      style={{
        height: scrolled ? undefined : fullHeight || undefined,
        marginBottom: scrolled ? Math.max(fullHeight - COMPACT_HEIGHT, 0) : 0,
      }}
      className={`sticky top-0 z-20 overflow-hidden bg-parchment-paper transition-[height,margin-bottom] duration-200 motion-reduce:transition-none ${scrolled ? "h-14" : ""}`}
    >
      <div
        ref={contentRef}
        className={`flex flex-col justify-center border-b border-parchment-rule ${inset} ${scrolled ? "h-full" : `${spacing}`}`}
      >
        {scrolled ? null : breadcrumbs}
        <h1
          className={`font-heading text-parchment-ink transition-[font-size] duration-200 motion-reduce:transition-none ${
            scrolled ? "text-[24px] font-medium leading-none" : size
          }`}
        >
          {title}
        </h1>
        {scrolled ? null : context}
      </div>
    </header>
  )
}
