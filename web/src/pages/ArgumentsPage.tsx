import { layoutClasses } from "@/lib/page-layouts"
import { useId, useRef, useState } from "react"
import { ArrowRightIcon, ChevronRightIcon } from "lucide-react"
import { ArgumentComposer } from "@/components/design/argument-composer"
import { Masthead } from "@/components/design/sticky-masthead"
import { ArgumentRows } from "@/pages/AllArgumentsPage"
import { createArgument, listArguments } from "@/lib/api"
import { hashHref, navigate } from "@/lib/router"
import { useRequest } from "@/lib/request"

const RECENT_LIMIT = 3

// The Arguments home: the composer, then the most recent arguments. Saving the text opens its argument view, which
// starts structuring. The view reads ?structure=1.
export function ArgumentsPage() {
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // A ref, not state: a second Enter in the same tick must see the first submit already running.
  const inFlight = useRef(false)
  const list = useRequest((signal) => listArguments(signal), [])
  // The strapline is the masthead's context line; the composer's textarea is described by it.
  const strapline = useId()
  // The empty home has no "View all arguments" link (pen F0fcCu, ybRpQ): there is nothing to view all of yet.
  const isEmpty = list.status === "ready" && list.data.length === 0

  const submit = async (text: string) => {
    if (inFlight.current) return
    inFlight.current = true
    setSaving(true)
    setError(null)
    try {
      const { id } = await createArgument(text)
      navigate(`/arguments/${id}?structure=1`)
    } catch {
      setError("Could not save the argument. Try again.")
      inFlight.current = false
      setSaving(false)
    }
  }

  return (
    // One section holds the masthead and the home column. The masthead is sticky within its containing block, so that
    // block must be the whole page, not the masthead alone. As a section, the masthead header is not the app's banner.
    <section className="flex w-full flex-col">
      <Masthead
        title="Make your case."
        size="text-[30px] font-medium leading-[1.08] md:text-[38px]"
        // The text lines up with the centred 760 px homeColumn below, with 40 px sides once the track no longer fits.
        inset="px-5 md:px-[max(40px,calc((100%-760px)/2))]"
        spacing="gap-[5px] py-3 md:pt-5 md:pb-[18px]"
        breadcrumbs={
          <nav aria-label="Breadcrumb">
            <ol className="flex items-center gap-2 text-[12px]">
              <li className="font-medium text-parchment-muted-ink">Workspace</li>
              <li aria-hidden="true" className="flex text-parchment-muted-ink">
                <ChevronRightIcon className="size-3" />
              </li>
              <li aria-current="page" className="font-semibold text-parchment-ink">
                Arguments
              </li>
            </ol>
          </nav>
        }
        context={
          <p id={strapline} className="text-[13px] leading-[1.46] text-parchment-muted-ink md:text-[14px]">
            Paste or describe an argument. Rough is fine.
          </p>
        }
      />
      <section className={layoutClasses("homeColumn")}>
        {/* A disabled fieldset disables the composer's textarea and send button while the POST runs. */}
        <fieldset disabled={saving} className="contents">
          <ArgumentComposer onSubmit={submit} describedBy={strapline} />
        </fieldset>
        {error ? (
          <p role="alert" className="text-[13px] text-parchment-destructive-ink">
            {error}
          </p>
        ) : null}
        {/* The pen's recent section: the header, a 1px rule under it, then the rows. Phone gap 10, desktop 12 (AwZsr, k5udzz). */}
        <div className="flex flex-col gap-[10px] md:gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-[23px] font-medium leading-[normal] text-parchment-ink md:text-[27px]">Recent arguments</h2>
            {!isEmpty && (
              <a
                href={hashHref("/arguments/all")}
                className="inline-flex h-11 items-center gap-1.5 text-[12px] font-semibold text-parchment-accent md:text-[13px]"
              >
                View all arguments
                <ArrowRightIcon aria-hidden="true" className="size-3.5" />
              </a>
            )}
          </div>
          <div className="h-px bg-parchment-rule" />
          <ArgumentRows list={list} limit={RECENT_LIMIT} />
        </div>
      </section>
    </section>
  )
}
