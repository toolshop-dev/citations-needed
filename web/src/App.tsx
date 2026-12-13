import { AppHeader, type NavDestinationId } from "@/components/design/app-header"
import { DesignSystemPage } from "@/pages/DesignSystemPage"
import { ArgumentPage } from "@/pages/ArgumentPage"
import { ArgumentsPage } from "@/pages/ArgumentsPage"
import { BookmarksPage } from "@/pages/BookmarksPage"
import { WorkPage } from "@/pages/WorkPage"
import { NewArgumentPage } from "@/pages/NewArgumentPage"
import { SettingsPage } from "@/pages/SettingsPage"
import { useBookmarks } from "@/lib/use-bookmarks"
import { usePhone } from "@/lib/use-media-query"
import { hashHref, useRoute } from "@/lib/router"
import { layoutClasses } from "@/lib/page-layouts"

export function App() {
  const route = useRoute()
  const bookmarks = useBookmarks()
  const phone = usePhone()

  if (route.name === "design") return <DesignSystemPage />

  const current: NavDestinationId | undefined =
    route.name === "bookmarks" ? "bookmarks" : route.name === "settings" ? "settings" : route.name === "work" || route.name === "not-found" ? undefined : "arguments"

  return (
    <div className="min-h-dvh bg-parchment-sheet text-parchment-ink">
      <AppHeader variant={phone ? "phone" : "desktop"} bookmarkCount={bookmarks.items.length} current={current} toHref={hashHref} />
      <main className={layoutClasses("pageShell")}>
        {route.name === "arguments" ? <ArgumentsPage /> : null}
        {route.name === "new-argument" ? <NewArgumentPage /> : null}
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
        {route.name === "not-found" ? <p className={`${layoutClasses("textPage")} text-sm text-parchment-muted-ink`}>This page does not exist.</p> : null}
      </main>
    </div>
  )
}
