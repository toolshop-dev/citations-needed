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

export const NAV_DESTINATIONS = [
  { id: "arguments", label: "Arguments", href: "/arguments" },
  { id: "bookmarks", label: "Bookmarks", href: "/bookmarks" },
  // Not in the pen's header (Arguments and Bookmarks only); kept by the user's decision in fix round 2.
  { id: "settings", label: "Settings", href: "/settings" },
] as const

export type NavDestinationId = (typeof NAV_DESTINATIONS)[number]["id"]

type AppHeaderProps = {
  variant: "desktop" | "phone"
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

// Pen (App header / desktop): the current destination is bold in the accent ink; the others are
// medium weight in the muted ink, Settings included. No underline.
// Pen (App header / desktop): a 40px link box with a 14px label. Hover adds the active
// wash and accent ink; the focus ring is drawn inside the link so nothing moves.
const linkClass =
  "group flex h-10 items-center gap-[7px] rounded-[6px] px-[9px] text-[14px] hover:bg-parchment-active-wash hover:text-parchment-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-parchment-accent"
const currentLinkClass = "font-bold text-parchment-accent"
const otherLinkClass = "font-medium text-parchment-muted-ink"
// Pen (phone menu): 15px items; the current one is bold accent with a check mark, the others medium ink.
const phoneItemClass = "text-[15px]"
const phoneCurrentItemClass = "font-bold text-parchment-accent"
const phoneOtherItemClass = "font-medium text-parchment-ink"

export function AppHeader({ variant, bookmarkCount, current, onNavigate, toHref = (href) => href, defaultMenuOpen, onSignOut }: AppHeaderProps) {
  const countFor = (id: NavDestinationId) => (id === "bookmarks" ? bookmarkCount : null)

  return (
    <header
      className={cn(
        "flex h-[60px] items-center justify-between gap-3 border-b border-border bg-card text-parchment-accent",
        variant === "desktop" ? "px-10" : "px-5",
      )}
    >
      <a
        href={toHref("/arguments")}
        onClick={() => onNavigate?.("/arguments")}
        className="flex items-center"
      >
        <BrandLockup variant="compact" />
      </a>

      {variant === "desktop" ? (
        <>
          <nav aria-label="Main" className="flex items-center gap-6">
            {NAV_DESTINATIONS.map((d) => {
              const count = countFor(d.id)
              return (
                <a
                  key={d.id}
                  href={toHref(d.href)}
                  aria-current={current === d.id ? "page" : undefined}
                  onClick={() => onNavigate?.(d.href)}
                  className={cn(linkClass, current === d.id ? currentLinkClass : otherLinkClass)}
                >
                  {d.label}
                  {count !== null && (
                    <span className="rounded-[4px] bg-parchment-count-wash px-1.5 py-[3px] text-[11px] font-semibold text-parchment-accent group-hover:bg-parchment-selected-wash">
                      {count}
                    </span>
                  )}
                </a>
              )
            })}
          </nav>
          {/* The account avatar sits after the primary navigation, not inside it (pen: Account navigation specimen). */}
          <div className="flex items-center">
            <AccountMenu onNavigate={onNavigate} onSignOut={onSignOut} toHref={toHref} />
          </div>
        </>
      ) : (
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
      )}
    </header>
  )
}
