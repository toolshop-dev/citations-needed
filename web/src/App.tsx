import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { AppHeader, type NavDestinationId } from "@/components/design/app-header"
import { AppSidebar } from "@/components/design/app-sidebar"
import { DesignSystemPage } from "@/pages/DesignSystemPage"
import { ArgumentPage } from "@/pages/ArgumentPage"
import { ArgumentsPage } from "@/pages/ArgumentsPage"
import { BookmarksPage } from "@/pages/BookmarksPage"
import { WorkPage } from "@/pages/WorkPage"
import { AllArgumentsPage } from "@/pages/AllArgumentsPage"
import { SettingsPage } from "@/pages/SettingsPage"
import { useBookmarks } from "@/lib/use-bookmarks"
import { usePhone } from "@/lib/use-media-query"
import { hashHref, navigate, navigateReplace, useRoute, usePathname } from "@/lib/router"
import { onUnauthorized, signOut } from "@/lib/api"
import { checkSession, type SessionStatus } from "@/lib/session"
import { guardTarget } from "@/lib/session-guard"
import { useRequest } from "@/lib/request"
import { SignedOutScreen } from "@/components/auth/signed-out"
import { AccountNotAvailableScreen } from "@/components/auth/account-not-available"
import { ServiceUnavailableScreen } from "@/components/auth/service-unavailable"
import { ForgotPasswordPage } from "@/components/auth/forgot-password"
import { CheckYourEmailScreen } from "@/components/auth/check-your-email"
import { SetNewPasswordPage } from "@/components/auth/set-new-password"
import { SignInPage } from "@/pages/SignInPage"
import { NotFoundPage } from "@/pages/NotFoundPage"
import { layoutClasses } from "@/lib/page-layouts"

// The reset pages are reached with no session, so they are chosen by pathname before the signed-in app (and its
// session check and bookmark fetch) is mounted. The reset link from WorkOS carries its token in ?token=.
export function App() {
  const pathname = usePathname()
  if (pathname === "/forgot-password") return <ForgotPasswordPage />
  if (pathname === "/check-your-email") return <CheckYourEmailScreen state="ResetLinkRequested" />
  if (pathname === "/set-password") {
    const token = new URLSearchParams(window.location.search).get("token")
    return <SetNewPasswordPage token={token} />
  }
  return <SignedInApp />
}

function SignedInApp() {
  const route = useRoute()
  const bookmarks = useBookmarks()
  const phone = usePhone()
  // The session is checked once on load. A failed check counts as unavailable, so the user is shown the service screen.
  const session = useRequest((signal) => checkSession(signal), [])
  const checked: SessionStatus | "loading" = session.status === "ready" ? session.data : session.status === "error" ? "unavailable" : "loading"
  // The server has already ended the session on sign-out, or expired it on a 401, and a sign-in has just answered: the
  // override takes the place of the check's answer, so the check is not run again for those.
  const [override, setOverride] = useState<SessionStatus | null>(null)
  // The number of the newest re-check started. An older re-check that answers later is dropped.
  const latestCheck = useRef(0)
  const status: SessionStatus | "loading" = override ?? checked

  // Once the check settles, a route the status does not allow is left for the one it points to.
  useEffect(() => {
    if (status === "loading") return
    const target = guardTarget(route, status)
    if (target) navigate(target)
  }, [route, status])

  // The New argument form is gone (#128): its composer lives on the Arguments home, so both old hashes land there. The
  // redirect replaces the old entry, so Back from the home does not return to the retired hash.
  useEffect(() => {
    if (route.name === "new-argument") navigateReplace("/arguments")
  }, [route])

  // A 401 from an app call ends the session. Only a signed-in user is listened to: a public screen's 401 sends nowhere.
  useEffect(() => {
    if (status !== "signed-in") return
    return onUnauthorized(() => {
      // A re-check already in flight must not commit an answer after the session has ended.
      latestCheck.current++
      setOverride("signed-out")
      navigate("/session-expired")
    })
  }, [status])

  // A layout switch unmounts the chrome, and with it the control that had focus. Focus then falls to body, so it moves to
  // the matching control in the new chrome. The chrome is the first child of the shell in both layouts.
  const shell = useRef<HTMLDivElement>(null)
  const chromeFocus = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const lost = chromeFocus.current
    chromeFocus.current = null
    if (!lost || lost.isConnected || document.activeElement !== document.body) return
    const control = phone ? 'button[aria-label="Menu"]' : '[aria-label="Collapse sidebar"], [aria-label="Expand sidebar"]'
    shell.current?.querySelector<HTMLElement>(control)?.focus()
  }, [phone])

  // Each re-check takes a number. Only the newest one commits its answer and navigates, so an older answer that lands
  // later cannot overwrite it. The commit comes before any navigation, so the guard never sees a status from before it.
  // Arguments is reached only on a signed-in answer. "stale" means a newer check has the say.
  async function recheck(): Promise<SessionStatus | "stale"> {
    const id = ++latestCheck.current
    const result = await checkSession()
    if (id !== latestCheck.current) return "stale"
    flushSync(() => setOverride(result))
    if (result === "signed-in") navigate("/arguments")
    return result
  }

  // The server serves the app shell at a bare /login (no hash), and that shows the sign-in form. Once the form has
  // navigated into the app by a hash route, the same path renders the app.
  if (window.location.pathname === "/login" && window.location.hash === "") return <SignInPage />
  if (route.name === "design") return <DesignSystemPage />
  // The auth screens have no app header: the user is not signed in on them.
  if (route.name === "signed-out") return <SignedOutScreen state="AfterSignOut" />
  if (route.name === "session-expired") return <SignedOutScreen state="SessionExpired" />
  if (route.name === "account-unavailable") return <AccountNotAvailableScreen state="AccountNotPermitted" />
  if (route.name === "service-unavailable") return <ServiceUnavailableScreen state="SignInServiceUnreachable" onRetry={recheck} />
  // The sign-in page also has no app header: the user has no session yet. A successful sign-in re-checks the session, so
  // the guard sees the new session before the page moves to Arguments.
  if (route.name === "login") return <SignInPage onSignedIn={recheck} />
  // A protected route renders nothing until the check settles, and nothing while the guard is about to move the user.
  if (status === "loading" || guardTarget(route, status) !== null) return null

  // Sign-out ends the session on the server, then shows the signed-out screen. If it fails, the user stays where they are.
  async function handleSignOut() {
    try {
      await signOut()
    } catch {
      return
    }
    // A re-check already in flight must not commit an answer after the session has ended.
    latestCheck.current++
    setOverride("signed-out")
    navigate("/signed-out")
  }

  // Settings is not a destination (issue 116): /settings marks no destination current.
  const current: NavDestinationId | undefined =
    route.name === "bookmarks" ? "bookmarks" : route.name === "arguments" || route.name === "all-arguments" || route.name === "argument" ? "arguments" : undefined

  // Phone: the header sits above the page. From md up: the sidebar sits beside the page column.
  return (
    <div
      ref={shell}
      onFocus={(e) => {
        chromeFocus.current = e.currentTarget.firstElementChild?.contains(e.target as Node) ? (e.target as HTMLElement) : null
      }}
      onBlur={() => {
        chromeFocus.current = null
      }}
      className={phone ? "min-h-dvh bg-parchment-paper text-parchment-ink" : "flex min-h-dvh bg-parchment-paper text-parchment-ink"}
    >
      {phone ? (
        <AppHeader variant="phone" bookmarkCount={bookmarks.items.length} current={current} toHref={hashHref} onSignOut={handleSignOut} />
      ) : (
        <AppSidebar bookmarkCount={bookmarks.items.length} current={current} toHref={hashHref} onSignOut={handleSignOut} />
      )}
      <div className={phone ? undefined : "min-w-0 flex-1"}>
        <main
          className={layoutClasses("pageShell", {
            wide: route.name === "argument",
            // The not-found page fills the viewport and centres its stack, so its shell drops the bottom padding at md and up.
            flush: route.name === "argument" || route.name === "not-found",
            // These pages pad themselves on phone, so their masthead's rule runs edge to edge. The others use the shell's sides.
            bleed: route.name === "arguments" || route.name === "all-arguments" || route.name === "settings" || route.name === "argument",
          })}
        >
          {route.name === "arguments" ? <ArgumentsPage /> : null}
          {route.name === "all-arguments" ? <AllArgumentsPage /> : null}
          {route.name === "argument" ? (
            <ArgumentPage
              key={route.id}
              id={route.id}
              structure={route.structure}
              claimId={route.claim}
              bookmarks={bookmarks.items}
              onBookmarksChanged={bookmarks.reload}
            />
          ) : null}
          {route.name === "bookmarks" ? (
            <BookmarksPage id={route.id} bookmarks={bookmarks.items} status={bookmarks.status} onChanged={bookmarks.reload} />
          ) : null}
          {route.name === "work" ? <WorkPage key={route.id} id={route.id} /> : null}
          {route.name === "settings" ? <SettingsPage /> : null}
          {route.name === "not-found" ? <NotFoundPage /> : null}
        </main>
      </div>
    </div>
  )
}
