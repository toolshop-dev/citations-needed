import { useId, useRef, useState, type KeyboardEvent, type MouseEvent } from "react"
import { Textarea } from "@/components/ui/textarea"
import { SubmitButton } from "@/components/design/submit-button"
import { cn } from "@/lib/utils"

export const COMPOSER_PLACEHOLDER = "Write your argument…"
const EMPTY_MESSAGE = "Write something first."

export type ArgumentComposerProps = {
  onSubmit: (text: string) => void
  className?: string
  // The id of the element that describes the textarea, such as the page's strapline. The error id joins it while shown.
  describedBy?: string
}

// Argument text entry. Enter submits; Shift+Enter inserts a line break.
export function ArgumentComposer({ onSubmit, className, describedBy }: ArgumentComposerProps) {
  const [text, setText] = useState("")
  const [error, setError] = useState<string | null>(null)
  const errorId = useId()
  const textRef = useRef<HTMLTextAreaElement>(null)
  const isEmpty = text.trim().length === 0

  // A click on the card (padding, the empty space beside the button, or the disabled button's
  // area, which passes clicks through) focuses the text. The caret goes to the end unless the
  // user already has a selection there, such as a drag that ended on the card.
  const focusText = (e: MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    if (target.closest("button") || target === textRef.current) return
    const box = textRef.current
    if (!box) return
    box.focus()
    if (box.selectionStart === box.selectionEnd) {
      box.setSelectionRange(box.value.length, box.value.length)
    }
  }

  const submit = () => {
    if (isEmpty) {
      setError(EMPTY_MESSAGE)
      return
    }
    setError(null)
    onSubmit(text)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // IME composition: Enter confirms a candidate and must not submit.
    const composing = e.nativeEvent.isComposing || e.keyCode === 229
    if (e.key === "Enter" && !e.shiftKey && !composing) {
      e.preventDefault()
      submit()
    }
  }

  return (
    // The gap below the card is the keyboard hint's (12 px, pen P9J1Yk). On phone, where the hint is hidden, it is the
    // validation message's (10 px, pen p9p84).
    <div className={cn("flex w-full flex-col gap-[10px] md:gap-3", className)}>
      {/* Only the message turns red on an error (pen zu26O): the card keeps its rule border. data-invalid marks the state. */}
      <div
        data-slot="argument-composer"
        data-invalid={error ? "true" : undefined}
        onClick={focusText}
        className="flex cursor-text flex-col gap-3 rounded-[7px] border border-parchment-rule bg-parchment-sheet px-4 pt-4 pb-3 focus-within:border-parchment-accent focus-within:ring-1 focus-within:ring-inset focus-within:ring-parchment-accent"
      >
        <Textarea
          ref={textRef}
          value={text}
          placeholder={COMPOSER_PLACEHOLDER}
          aria-label="Your argument"
          aria-describedby={[describedBy, error ? errorId : undefined].filter(Boolean).join(" ") || undefined}
          aria-invalid={error ? true : undefined}
          onChange={(e) => {
            setText(e.target.value)
            if (error) setError(null)
          }}
          onKeyDown={onKeyDown}
          className="field-sizing-content max-h-48 min-h-[64px] w-full resize-none md:min-h-[84px] overflow-y-auto border-0 bg-transparent p-0 text-base leading-[1.46] text-parchment-ink placeholder:text-parchment-muted-ink focus-visible:border-0 focus-visible:ring-0 aria-invalid:border-0 aria-invalid:ring-0 md:text-base dark:bg-transparent"
        />
        <div data-slot="composer-actions" className="flex items-center justify-end gap-2">
          <SubmitButton disabled={isEmpty} onClick={submit} />
        </div>
      </div>
      <p className="hidden text-xs text-parchment-muted-ink sm:block">Enter to send · Shift+Enter for a new line</p>
      {error && (
        <p id={errorId} role="alert" className="text-[13px] text-parchment-destructive-ink">
          {error}
        </p>
      )}
    </div>
  )
}
