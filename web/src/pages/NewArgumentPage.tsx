import { layoutClasses } from "@/lib/page-layouts"
import { useRef, useState } from "react"
import { ArgumentComposer } from "@/components/design/argument-composer"
import { createArgument } from "@/lib/api"
import { hashHref, navigate } from "@/lib/router"

// Saving the text opens its argument view, which starts structuring. The view reads ?structure=1.
export function NewArgumentPage() {
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // A ref, not state: a second Enter in the same tick must see the first submit already running.
  const inFlight = useRef(false)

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
    <section className={layoutClasses("formColumn")}>
      <a href={hashHref("/arguments")} className="self-start py-[7px] text-[13px] font-semibold text-parchment-accent">←  Arguments</a>
      <h1 className="font-heading text-[38px] text-parchment-ink md:text-[48px]">New argument</h1>
      {/* A disabled fieldset disables the composer's textarea and send button while the POST runs. */}
      <fieldset disabled={saving} className="contents">
        <ArgumentComposer onSubmit={submit} />
      </fieldset>
      {error ? (
        <p role="alert" className="text-[13px] text-parchment-destructive-ink">
          {error}
        </p>
      ) : null}
    </section>
  )
}
