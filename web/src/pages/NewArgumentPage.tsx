import { useState } from "react"
import { ArgumentComposer } from "@/components/design/argument-composer"
import { createArgument } from "@/lib/api"
import { navigate } from "@/lib/router"

// Saving the text opens its argument view, which starts structuring. The view reads ?structure=1.
export function NewArgumentPage() {
  const [error, setError] = useState<string | null>(null)

  const submit = async (text: string) => {
    setError(null)
    try {
      const { id } = await createArgument(text)
      navigate(`/arguments/${id}?structure=1`)
    } catch {
      setError("Could not save the argument. Try again.")
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <h1 className="font-heading text-2xl text-parchment-ink">New argument</h1>
      <ArgumentComposer onSubmit={submit} />
      <p className="text-[13px] text-parchment-muted-ink">Paste or describe an argument. Rough is fine.</p>
      {error ? (
        <p role="alert" className="text-[13px] text-parchment-destructive-ink">
          {error}
        </p>
      ) : null}
    </section>
  )
}
