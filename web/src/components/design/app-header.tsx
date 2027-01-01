import { useRef } from "react"
import { MenuIcon } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { AccountMenu } from "@/components/design/account-menu"
import { BrandLockup } from "@/components/design/logo"
import { cn } from "@/lib/utils"

// Phone only (below md). From md up the sidebar (app-sidebar.tsx) carries these destinations.
export const NAV_DESTINATIONS = [
  { id: "arguments", label: "Arguments", href: "/arguments" },
  { id: "bookmarks", label: "Bookmarks", href: "/bookmarks" },
] as const

export type NavDestinationId = (typeof NAV_DESTINATIONS)[number]["id"]

type AppHeaderProps = {
  variant: "phone"
  bookmarkCount: number
  current?: NavDestinationId
  onNavigate?: (href: string) => void
  // Maps each destination path to the href the app serves it at (the app uses hash routes).
  toHref?: (href: string) => string
  // Stories use this to show the phone menu already open.
  defaultMenuOpen?: boolean
  // Called when Sign out is chosen in the account menu.
  onSignOut?: () => void
}

// Pen (Navigation menu · Phone, Expanded navigation): a full-width panel under the header, on the sheet fill with 20 px
// padding and 18 px between items. The popup is anchored to the header bar, so w-(--anchor-width) spans the bar.
const phonePanelClass = "flex w-(--anchor-width) flex-col gap-[18px] rounded-none border-0 bg-parchment-sheet p-5 shadow-none"

// Pen (phone menu): 15px items, with no inset of their own (the panel's 20 px is the inset); the current one is bold accent
// with a check mark, the others medium ink.
const phoneItemClass = "rounded-none px-0 py-0 text-[15px] leading-[1.43]"
const phoneCurrentItemClass = "font-bold text-parchment-accent"
const phoneOtherItemClass = "font-medium text-parchment-ink"

export function AppHeader({ bookmarkCount, current, onNavigate, toHref = (href) => href, defaultMenuOpen, onSignOut }: AppHeaderProps) {
  const countFor = (id: NavDestinationId) => (id === "bookmarks" ? bookmarkCount : null)
  // The phone menu's panel is positioned against this bar, not the Menu button.
  const bar = useRef<HTMLElement>(null)

  return (
    <header ref={bar} className="flex h-[60px] items-center justify-between gap-3 border-b border-border bg-card px-5 text-parchment-accent">
      <a
        href={toHref("/arguments")}
        onClick={() => onNavigate?.("/arguments")}
        className="flex items-center"
      >
        <BrandLockup variant="compact" />
      </a>

      <div className="flex items-center gap-3">
        <DropdownMenu defaultOpen={defaultMenuOpen}>
          <DropdownMenuTrigger
            aria-label="Menu"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius)] p-2 text-parchment-accent"
          >
            <MenuIcon className="size-[18px]" aria-hidden="true" />
          </DropdownMenuTrigger>
          {/* No collision padding: the panel is exactly the bar's width, so the default 5 px inset would push it off the edge. */}
          <DropdownMenuContent anchor={bar} align="start" sideOffset={0} collisionPadding={0} className={phonePanelClass}>
            {NAV_DESTINATIONS.map((d) => (
              <DropdownMenuItem
                key={d.id}
                render={<a href={toHref(d.href)} onClick={() => onNavigate?.(d.href)} />}
                aria-current={current === d.id ? "page" : undefined}
                className={cn(phoneItemClass, current === d.id ? phoneCurrentItemClass : phoneOtherItemClass)}
              >
                {d.label}
                {countFor(d.id) !== null && (
                  <>
                    {/* The spaces stay outside aria-hidden so the name reads "Bookmarks 2"; only the dot is hidden. */}
                    {"  "}
                    <span aria-hidden="true">{"·"}</span>
                    {"  "}
                    {countFor(d.id)}
                  </>
                )}
                {current === d.id && <span aria-hidden="true">{"  ✓"}</span>}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <AccountMenu onNavigate={onNavigate} onSignOut={onSignOut} toHref={toHref} />
      </div>
    </header>
  )
}
