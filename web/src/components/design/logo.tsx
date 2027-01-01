import compactLockup from "@/assets/logo/OlrYT.svg"
import standardLockup from "@/assets/logo/C7qpIk.svg"
import displayLockup from "@/assets/logo/fNjGe.svg"
import sidebarLockup from "@/assets/logo/IS5jY.svg"
import mark16 from "@/assets/logo/ApO5u.svg"
import mark20 from "@/assets/logo/lawcH.svg"
import mark24 from "@/assets/logo/y9ntD0.svg"
import mark32 from "@/assets/logo/w3ucc.svg"
import mark48 from "@/assets/logo/GZcAP.svg"

// The mark and the wordmark are exported SVGs from the pen, with the lettering outlined. They do not
// use the web font, so the brand shows the same before Source Serif 4 or Source Serif 4 has loaded.
const MARK_SIZES = [16, 20, 24, 32, 48] as const
export type MarkSize = (typeof MARK_SIZES)[number]

const MARKS: Record<MarkSize, string> = { 16: mark16, 20: mark20, 24: mark24, 32: mark32, 48: mark48 }

const LOCKUPS = {
  // The compact lockup with 21px lettering and the same 24px mark (the expanded desktop sidebar).
  sidebar: { src: sidebarLockup, width: 182, height: 29 },
  compact: { src: compactLockup, width: 199, height: 32 },
  standard: { src: standardLockup, width: 265, height: 43 },
  display: { src: displayLockup, width: 398, height: 64 },
} as const
export type LockupVariant = keyof typeof LOCKUPS

export function BrandMark({ size, className }: { size: MarkSize; className?: string }) {
  return <img src={MARKS[size]} width={size} height={size} alt="Citations Needed mark" className={className} />
}

export function BrandLockup({ variant, className }: { variant: LockupVariant; className?: string }) {
  const { src, width, height } = LOCKUPS[variant]
  return <img src={src} width={width} height={height} alt="Citations Needed" className={className} />
}
