import { layoutClasses } from "@/lib/page-layouts"
import { useRef, useState } from "react"
import { ArgumentComposer } from "@/components/design/argument-composer"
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
  const composer = useRef<HTMLFieldSetElement>(null)

  // The home's empty state action: focus the composer. It posts nothing.
  const focusComposer = () => composer.current?.querySelector("textarea")?.focus()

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
    <section className={layoutClasses("homeColumn")}>
      <h1 className="font-heading text-[38px] text-parchment-ink md:text-[48px]">Make your case.</h1>
      {/* A disabled fieldset disables the composer's textarea and send button while the POST runs. */}
      <fieldset ref={composer} disabled={saving} className="contents">
        <ArgumentComposer onSubmit={submit} />
      </fieldset>
      {error ? (
        <p role="alert" className="text-[13px] text-parchment-destructive-ink">
          {error}
        </p>
      ) : null}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-[23px] text-parchment-ink md:text-[27px]">Recent arguments</h2>
          <a href={hashHref("/arguments/all")} className="text-[13px] font-semibold text-parchment-accent">
            View all arguments
          </a>
        </div>
        <ArgumentRows list={list} limit={RECENT_LIMIT} onStart={focusComposer} />
      </div>
    </section>
  )
}
