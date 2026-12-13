import type { Route } from "@/lib/router"
import type { SessionStatus } from "@/lib/session"

// Routes anyone may see, signed in or not. Every other route is protected.
const PUBLIC_ROUTES = new Set<Route["name"]>(["design", "sign-in", "signed-out", "session-expired", "account-unavailable", "service-unavailable"])

// The path a route must go to for this session status, or null to stay. Pure: App calls it when the check settles.
export function guardTarget(route: Route, status: SessionStatus): string | null {
  if (route.name === "sign-in") {
    if (status === "signed-in") return "/arguments"
    if (status === "unavailable") return "/service-unavailable"
    return null
  }
  if (route.name === "service-unavailable") {
    if (status === "signed-in") return "/arguments"
    if (status === "signed-out") return "/sign-in"
    return null
  }
  if (PUBLIC_ROUTES.has(route.name)) return null
  if (status === "signed-out") return "/sign-in"
  if (status === "unavailable") return "/service-unavailable"
  return null
}
