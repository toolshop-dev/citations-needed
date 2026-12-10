import { BookOpenIcon, MenuIcon } from "lucide-react"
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

const linkClass =
  "rounded-[var(--radius)] px-2 py-1 text-sm text-parchment-accent hover:bg-accent aria-[current=page]:font-semibold aria-[current=page]:underline"

// Settings is a secondary control (DESIGN_SPEC section 4): quieter ink, lighter weight, no count.
const secondaryLinkClass =
  "rounded-[var(--radius)] px-2 py-1 text-sm font-normal text-parchment-muted-ink hover:bg-accent aria-[current=page]:font-semibold aria-[current=page]:underline"

export function AppHeader({ variant, bookmarkCount, current, onNavigate, toHref = (href) => href, defaultMenuOpen }: AppHeaderProps) {
  const countFor = (id: NavDestinationId) => (id === "bookmarks" ? bookmarkCount : null)

  return (
    <header className="flex h-[60px] items-center justify-between gap-4 border-b border-border bg-card px-4 text-parchment-accent">
      <a
        href={toHref("/arguments")}
        onClick={() => onNavigate?.("/arguments")}
        className="flex items-center gap-2 font-heading text-2xl font-semibold text-parchment-ink"
      >
        <BookOpenIcon className="size-[18px]" aria-hidden="true" />
        Citations Needed
      </a>

      {variant === "desktop" ? (
        <nav aria-label="Main" className="flex items-center gap-1">
          {NAV_DESTINATIONS.map((d) => {
            const count = countFor(d.id)
            return (
              <a
                key={d.id}
                href={toHref(d.href)}
                aria-current={current === d.id ? "page" : undefined}
                onClick={() => onNavigate?.(d.href)}
                className={cn(d.id === "settings" ? secondaryLinkClass : linkClass)}
              >
                {d.label}
                {count !== null && <span className="ml-1 text-parchment-muted-ink">{count}</span>}
              </a>
            )
          })}
        </nav>
      ) : (
        <DropdownMenu defaultOpen={defaultMenuOpen}>
          <DropdownMenuTrigger
            aria-label="Menu"
            className="flex items-center rounded-[var(--radius)] border border-border bg-card p-2 text-parchment-accent"
          >
            <MenuIcon className="size-5" aria-hidden="true" />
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
