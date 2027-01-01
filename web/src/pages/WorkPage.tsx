import { useEffect, useState } from "react"
import { type WorkDetail, getWork } from "@/lib/api"
import { layoutClasses } from "@/lib/page-layouts"
import { hashHref } from "@/lib/router"

type View = { kind: "loading" } | { kind: "error" } | { kind: "ready"; work: WorkDetail }

// Every use of one work the owner holds: where it is cited, and what they bookmarked from it.
export function WorkPage({ id }: { id: string }) {
  const [view, setView] = useState<View>({ kind: "loading" })

  useEffect(() => {
    // The host keys this page by the work id, so each id starts in the loading state.
    const controller = new AbortController()
    getWork(id, controller.signal).then(
      (work) => setView({ kind: "ready", work }),
      () => {
        if (!controller.signal.aborted) setView({ kind: "error" })
      },
    )
    return () => controller.abort()
  }, [id])

  if (view.kind === "loading") return <p role="status" className="text-sm text-parchment-muted-ink">Loading the work…</p>
  if (view.kind === "error") return <p role="alert" className="text-sm text-parchment-destructive-ink">Could not load this work.</p>

  const { work } = view
  return (
    <article className={`${layoutClasses("textPage")} min-w-0 text-parchment-accent`}>
      <header className="flex flex-col gap-1">
        <h1 className="font-heading text-[38px] leading-[1.08] text-parchment-ink md:text-[48px] md:leading-[1.08]">{work.title}</h1>
        {work.doi ? <p className="text-xs text-parchment-muted-ink">{work.doi}</p> : null}
      </header>

      <section aria-label="Arguments" className="flex flex-col gap-2">
        <h2 className="text-xs font-semibold text-parchment-muted-ink">Arguments</h2>
        {work.arguments.length === 0 ? <p className="text-sm text-parchment-muted-ink">Not used yet.</p> : null}
        <ul className="flex flex-col gap-1">
          {work.arguments.map((a) => (
            <li key={a.id}>
              <a href={hashHref(`/arguments/${a.id}`)} className="text-sm underline">{a.title}</a>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Claims" className="flex flex-col gap-2">
        <h2 className="text-xs font-semibold text-parchment-muted-ink">Claims</h2>
        {work.claims.length === 0 ? <p className="text-sm text-parchment-muted-ink">Not used yet.</p> : null}
        <ul className="flex flex-col gap-2">
          {work.claims.map((c) => (
            <li key={c.id} className="flex flex-col gap-0.5">
              <a href={hashHref(`/arguments/${c.argumentId}?claim=${c.id}`)} className="text-sm underline">{c.text}</a>
              <span className="text-xs text-parchment-muted-ink">{c.argumentTitle}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Bookmarks" className="flex flex-col gap-2">
        <h2 className="text-xs font-semibold text-parchment-muted-ink">Bookmarks</h2>
        {work.bookmarks.length === 0 ? <p className="text-sm text-parchment-muted-ink">Not used yet.</p> : null}
        <ul className="flex flex-col gap-2">
          {work.bookmarks.map((b) => (
            <li key={b.id} className="flex flex-col gap-0.5">
              <a href={hashHref(`/bookmarks/${b.id}`)} className="text-sm underline">{b.claimText}</a>
              <span className="text-xs text-parchment-muted-ink">{b.argumentTitle}</span>
            </li>
          ))}
        </ul>
      </section>
    </article>
  )
}
