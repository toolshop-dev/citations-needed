import type { KeyboardEvent } from "react"
import { LogOut, Settings, SlidersHorizontal, UserRound } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { hashHref } from "@/lib/router"
import { cn } from "@/lib/utils"

// Pen (Account navigation specimen, "Account avatar trigger"): a 40px circle with the sheet fill and rule stroke.
// Open: active-wash fill and accent stroke. Focus-visible: a 2px accent stroke drawn inside the circle.
const triggerClass =
  "flex size-10 shrink-0 items-center justify-center rounded-full border border-parchment-rule bg-parchment-sheet text-parchment-accent outline-none data-popup-open:border-parchment-accent data-popup-open:bg-parchment-active-wash focus-visible:border-2 focus-visible:border-parchment-accent focus-visible:ring-0"

// Pen (Desktop Sidebar, "Account control"): a full-width row with the 40px avatar and the text "Account". Same menu, same label.
// The focus ring is outside the row, because the avatar would cover an inset ring at the left edge.
const labelledTriggerClass =
  "flex h-10 w-full items-center gap-2.5 rounded-[6px] text-[13px] font-medium text-parchment-ink outline-none hover:bg-parchment-active-wash data-popup-open:bg-parchment-active-wash focus-visible:ring-2 focus-visible:ring-parchment-accent"
const labelledAvatarClass =
  "flex size-10 shrink-0 items-center justify-center rounded-full border border-parchment-rule bg-parchment-sheet text-parchment-accent"

// Storybook only: these classes force the open and focus-visible looks. The app never sets previewState.
const previewOpenClass = "border-parchment-accent bg-parchment-active-wash"
const previewFocusClass = "border-2 border-parchment-accent"

// Pen (Account dropdown): 240px wide, sheet fill, rule stroke, 7px radius, padding 6, gap 3.
const contentClass = "flex w-60 flex-col gap-[3px] rounded-[7px] p-1.5"
const itemClass = "h-auto min-h-9 gap-[9px] rounded-[4px] px-[9px] py-2 text-[13px] font-semibold text-parchment-ink"

export type AccountMenuPreview = "closed" | "open" | "focus-visible"
export type AccountMenuLayout = "avatar" | "labelled"

type AccountMenuProps = {
  // "avatar" (default, the header) is the 40px circle; "labelled" (the sidebar) is a full-width row with the text Account.
  layout?: AccountMenuLayout
  // Called with the app path (for example "/settings") when Model settings is chosen.
  onNavigate?: (href: string) => void
  // Called when Sign out is chosen; the menu closes.
  onSignOut?: () => void
  // Maps a path to the href the app serves it at (the app uses hash routes).
  toHref?: (href: string) => string
  // Stories use this to show the menu already open.
  defaultOpen?: boolean
  // Stories only: forces the trigger's look for a state. Unset in the app, where base-ui's own open and focus state applies.
  previewState?: AccountMenuPreview
}

// Base-ui keeps disabled items in the arrow-key path. Pen note: arrow keys move between items, and User preferences is
// disabled, so the arrows skip it. Runs in capture phase so base-ui's own arrow handling does not also move focus.
function moveToEnabledItem(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return
  const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])'))
  if (items.length === 0) return
  const index = items.indexOf(document.activeElement as HTMLElement)
  const step = event.key === "ArrowDown" ? 1 : -1
  const next = index === -1 ? (step === 1 ? 0 : items.length - 1) : (index + step + items.length) % items.length
  event.preventDefault()
  event.stopPropagation()
  items[next].focus()
}

export function AccountMenu({ layout = "avatar", onNavigate, onSignOut, toHref = hashHref, defaultOpen, previewState }: AccountMenuProps) {
  const labelled = layout === "labelled"
  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger
        aria-label="Account menu"
        aria-haspopup="menu"
        className={cn(
          labelled ? labelledTriggerClass : triggerClass,
          previewState === "open" && previewOpenClass,
          previewState === "focus-visible" && previewFocusClass,
        )}
      >
        {labelled ? (
          <>
            <span className={labelledAvatarClass}>
              <UserRound className="size-4" aria-hidden="true" />
            </span>
            <span>Account</span>
          </>
        ) : (
          <UserRound className="size-4" aria-hidden="true" />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent className={contentClass} onKeyDownCapture={moveToEnabledItem}>
        <div role="presentation" className="px-[9px] pt-1.5 pb-1 text-[10px] font-bold tracking-[1.2px] text-parchment-muted-ink">
          ACCOUNT
        </div>
        <DropdownMenuItem
          className={cn(itemClass, "bg-parchment-active-wash")}
          render={<a href={toHref("/settings")} onClick={() => onNavigate?.("/settings")} />}
        >
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          Model settings
        </DropdownMenuItem>
        <DropdownMenuItem disabled className={cn(itemClass, "text-parchment-muted-ink data-disabled:opacity-100")}>
          <Settings className="size-4" aria-hidden="true" />
          <span className="flex flex-col">
            <span>User preferences</span>
            <span className="text-[11px] font-normal text-parchment-muted-ink">Coming later</span>
          </span>
        </DropdownMenuItem>
        <div role="separator" className="my-1 h-px bg-parchment-rule" />
        <DropdownMenuItem className={cn(itemClass, "text-parchment-destructive-ink")} onClick={() => onSignOut?.()}>
          <LogOut className="size-4" aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
