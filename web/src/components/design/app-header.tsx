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

// Pen (phone menu): 15px items; the current one is bold accent with a check mark, the others medium ink.
const phoneItemClass = "text-[15px]"
const phoneCurrentItemClass = "font-bold text-parchment-accent"
const phoneOtherItemClass = "font-medium text-parchment-ink"

export function AppHeader({ bookmarkCount, current, onNavigate, toHref = (href) => href, defaultMenuOpen, onSignOut }: AppHeaderProps) {
  const countFor = (id: NavDestinationId) => (id === "bookmarks" ? bookmarkCount : null)

  return (
    <header className="flex h-[60px] items-center justify-between gap-3 border-b border-border bg-card px-5 text-parchment-accent">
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
          <DropdownMenuContent>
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
