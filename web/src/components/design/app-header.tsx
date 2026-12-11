import { BookOpenIcon, ChevronDownIcon } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

export const NAV_DESTINATIONS = [
  { id: "arguments", label: "Arguments", href: "/arguments" },
  { id: "bookmarks", label: "Bookmarks", href: "/bookmarks" },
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
}

// Pen (App header / desktop): the current destination is bold in the accent ink; the others are
// medium weight in the muted ink, Settings included. No underline.
// Pen (Navigation interaction states): a 40px link box with a 13px label. Hover adds the active
// wash and accent ink; the focus ring is drawn inside the link so nothing moves.
const linkClass =
  "group flex h-10 items-center gap-[7px] rounded-[6px] px-[9px] text-[13px] hover:bg-parchment-active-wash hover:text-parchment-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-parchment-accent"
const currentLinkClass = "font-bold text-parchment-accent"
const otherLinkClass = "font-medium text-parchment-muted-ink"

export function AppHeader({ variant, bookmarkCount, current, onNavigate, toHref = (href) => href, defaultMenuOpen }: AppHeaderProps) {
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
        className="flex items-center gap-[9px]"
      >
        <BookOpenIcon aria-hidden="true" className="size-[18px] text-parchment-accent" />
        <span className="font-heading text-[24px] font-semibold leading-none text-parchment-ink">Citations Needed</span>
      </a>

      {variant === "desktop" ? (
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
      ) : (
        <DropdownMenu defaultOpen={defaultMenuOpen}>
          <DropdownMenuTrigger
            aria-label="Menu"
            className="flex items-center gap-1 rounded-[var(--radius)] border border-border bg-card px-2.5 py-1.5 text-sm text-parchment-accent"
          >
            Menu
            <ChevronDownIcon className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {NAV_DESTINATIONS.map((d) => (
              <DropdownMenuItem
                key={d.id}
                render={<a href={toHref(d.href)} onClick={() => onNavigate?.(d.href)} />}
                aria-current={current === d.id ? "page" : undefined}
              >
                {d.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </header>
  )
}
