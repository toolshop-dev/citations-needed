import { useEffect, useState } from "react"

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

// The compact title bar that pins to the top of the viewport once a page scrolls. The anchor is zero-height and sticky,
// so it takes no space in the column and the page's own masthead does not move when the bar appears. It must be the
// first child of a column with no gap, so the anchor adds no space above the masthead.
export function MastheadAnchor({ title }: { title: string }) {
  const scrolled = useScrolled()
  return (
    <div className="sticky top-0 z-20 h-0">
      {scrolled ? (
        <div
          aria-hidden="true"
          data-slot="compact-masthead"
          className="absolute inset-x-0 top-0 flex h-14 items-center border-b border-parchment-rule bg-parchment-paper px-5 md:px-10 animate-in fade-in duration-200 motion-reduce:animate-none"
        >
          <p className="truncate font-heading text-[24px] font-medium leading-none text-parchment-ink">{title}</p>
        </div>
      ) : null}
    </div>
  )
}
