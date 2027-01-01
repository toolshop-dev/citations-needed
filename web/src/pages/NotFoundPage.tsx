import { layoutClasses } from "@/lib/page-layouts"
import { hashHref } from "@/lib/router"

// The not-found page (pen frame BNQbn): a heading, one line of text and a link back to the Arguments home. Its layout
// comes from pageLayouts (notFound). The heading uses the serif face, as the pen does.
export function NotFoundPage() {
  return (
    <section className={layoutClasses("notFound")}>
      <h1 className="font-heading text-[38px] font-semibold text-parchment-ink">Page not found</h1>
      <p className="text-[15px] text-parchment-muted-ink">There is nothing at this address.</p>
      <a
        href={hashHref("/arguments")}
        className="rounded-sm text-[14px] font-semibold text-parchment-ink underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        Back to Citations Needed
      </a>
    </section>
  )
}
