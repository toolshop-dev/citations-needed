// Whether a media query matches now. Without matchMedia (jsdom, old browsers) it is false, so the desktop layout is used.
import { useSyncExternalStore } from "react"

// Phone width is below 768px (DESIGN_SPEC section 8).
export const PHONE_QUERY = "(max-width: 767px)"

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = typeof window.matchMedia === "function" ? window.matchMedia(query) : undefined
      list?.addEventListener?.("change", onChange)
      return () => list?.removeEventListener?.("change", onChange)
    },
    () => (typeof window.matchMedia === "function" ? window.matchMedia(query).matches : false),
    () => false,
  )
}

export const usePhone = () => useMediaQuery(PHONE_QUERY)
