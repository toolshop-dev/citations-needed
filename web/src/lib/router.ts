// Hash routing by hand: the app's destinations are few, and the server serves index.html at /.
import { useSyncExternalStore } from "react"

export type Route =
  | { name: "arguments" }
  | { name: "all-arguments" }
  | { name: "new-argument" }
  | { name: "argument"; id: string; structure: boolean; claim?: string }
  | { name: "bookmarks"; id: string | null }
  | { name: "work"; id: string }
  | { name: "settings" }
  | { name: "design" }
  | { name: "signed-out" }
  | { name: "login" }
  | { name: "session-expired" }
  | { name: "account-unavailable" }
  | { name: "service-unavailable" }
  | { name: "not-found" }

// Reads "#/arguments/7?structure=1" and "#/arguments/7?claim=12" style hashes. The query is only used by the argument view.
export function parseRoute(hash: string): Route {
  const [pathPart = "", query = ""] = hash.replace(/^#/, "").split("?", 2)
  let parts: string[]
  try {
    parts = pathPart.split("/").filter(Boolean).map((p) => decodeURIComponent(p))
  } catch {
    // A malformed escape such as %E0%A4%A is a bad link, not a crash: it is the not-found route.
    return { name: "not-found" }
  }
  const [head, id] = parts
  if (parts.length === 0 || (head === "arguments" && parts.length === 1)) return { name: "arguments" }
  if (head === "arguments" && parts.length === 2 && id === "all") return { name: "all-arguments" }
  if (head === "arguments" && parts.length === 2 && id === "new") return { name: "new-argument" }
  if (head === "new-argument" && parts.length === 1) return { name: "new-argument" }
  if (head === "arguments" && parts.length === 2) {
    const params = new URLSearchParams(query)
    const claim = params.get("claim")
    return { name: "argument", id, structure: params.get("structure") === "1", ...(claim ? { claim } : {}) }
  }
  if (head === "bookmarks" && parts.length <= 2) return { name: "bookmarks", id: id ?? null }
  if (head === "works" && parts.length === 2) return { name: "work", id }
  if (head === "settings" && parts.length === 1) return { name: "settings" }
  if (head === "design" && parts.length === 1) return { name: "design" }
  if (head === "signed-out" && parts.length === 1) return { name: "signed-out" }
  if (head === "login" && parts.length === 1) return { name: "login" }
  if (head === "session-expired" && parts.length === 1) return { name: "session-expired" }
  if (head === "account-unavailable" && parts.length === 1) return { name: "account-unavailable" }
  if (head === "service-unavailable" && parts.length === 1) return { name: "service-unavailable" }
  return { name: "not-found" }
}

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange)
  return () => window.removeEventListener("hashchange", onChange)
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  return parseRoute(hash)
}

// Takes a path such as "/arguments/new" and returns the href that reaches it.
export const hashHref = (path: string) => `#${path}`

export function navigate(path: string) {
  window.location.hash = path
}

// Moves to a path by replacing the current history entry, so Back does not return to the entry it leaves. Used for
// redirects from retired hashes. The hashchange it fires still updates useRoute.
export function navigateReplace(path: string) {
  window.location.replace(`#${path}`)
}

// The pathname, for the pages reached without a session (the reset pages). Hash routes ignore it.
function subscribePath(onChange: () => void) {
  window.addEventListener("popstate", onChange)
  return () => window.removeEventListener("popstate", onChange)
}

export function usePathname(): string {
  return useSyncExternalStore(subscribePath, () => window.location.pathname)
}

// Moves to a pathname without a reload, and tells usePathname's subscribers.
export function navigatePath(path: string) {
  window.history.pushState({}, "", path)
  window.dispatchEvent(new PopStateEvent("popstate"))
}
