import { STRENGTH_LABELS, type StrengthScore } from "@/lib/password-strength"

// Five segments, one per zxcvbn score step: a score of 0 fills one segment, a score of 4 fills all five. The text
// label names the score, so the level is read as words as well as by the bar.
export function PasswordStrengthMeter({ score }: { score: StrengthScore }) {
  const filled = score + 1
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-[12px]">
        <span className="text-parchment-muted-ink">Password strength</span>
        <span role="status" className="font-semibold text-parchment-ink">
          {STRENGTH_LABELS[score]}
        </span>
      </div>
      <div className="flex gap-1" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((segment) => (
          <span
            key={segment}
            data-segment=""
            data-filled={segment <= filled ? "true" : "false"}
            className={`h-1 flex-1 rounded-full ${segment <= filled ? "bg-parchment-accent" : "bg-parchment-rule"}`}
          />
        ))}
      </div>
    </div>
  )
}
