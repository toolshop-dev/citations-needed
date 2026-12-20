import { useState } from "react"
import { Bookmark, Files, PanelLeftClose, PanelLeftOpen, type LucideIcon } from "lucide-react"
import { AccountMenu } from "@/components/design/account-menu"
import { NAV_DESTINATIONS, type NavDestinationId } from "@/components/design/app-header"
import { BrandLockup, BrandMark } from "@/components/design/logo"
import { readSidebarCollapsed, writeSidebarCollapsed } from "@/lib/sidebar-state"
import { cn } from "@/lib/utils"

// Pen (Desktop Sidebar, expanded cZYoA and collapsed Xu776): 248px expanded, 72px collapsed, full height.
const EXPANDED_WIDTH = "w-[248px]"
const COLLAPSED_WIDTH = "w-[72px]"

const DESTINATION_ICONS: Record<NavDestinationId, LucideIcon> = { arguments: Files, bookmarks: Bookmark }

// Pen: a 40px link box with a 6px radius. The current destination has the selected wash, accent ink and bold type.
const linkClass =
  "group flex h-10 w-full items-center rounded-[6px] text-[13px] hover:bg-parchment-active-wash hover:text-parchment-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-parchment-accent"
const currentLinkClass = "bg-parchment-selected-wash font-bold text-parchment-accent"
const otherLinkClass = "font-medium text-parchment-muted-ink"

const toggleClass =
  "flex h-10 w-full items-center rounded-[6px] text-[12px] font-medium text-parchment-muted-ink hover:bg-parchment-active-wash hover:text-parchment-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-parchment-accent"

type AppSidebarProps = {
  bookmarkCount: number
  current?: NavDestinationId
  onNavigate?: (href: string) => void
  // Maps each destination path to the href the app serves it at (the app uses hash routes).
  toHref?: (href: string) => string
  // Called when Sign out is chosen in the account menu.
  onSignOut?: () => void
  // Stories and tests use this to set the collapsed state. When it is set, the stored value is neither read nor written.
  defaultCollapsed?: boolean
}

export function AppSidebar({
  bookmarkCount,
  current,
  onNavigate,
  toHref = (href) => href,
  onSignOut,
  defaultCollapsed,
}: AppSidebarProps) {
  // Read in the initialiser so the first paint already has the right width.
  const [collapsed, setCollapsed] = useState(() => defaultCollapsed ?? readSidebarCollapsed())
  const expanded = !collapsed
  const countFor = (id: NavDestinationId) => (id === "bookmarks" ? bookmarkCount : null)

  return (
    <aside
      className={cn(
        "sticky top-0 flex h-dvh shrink-0 flex-col gap-[18px] border-r border-parchment-rule bg-parchment-secondary-paper px-4 pt-5 pb-4 text-parchment-ink",
        "transition-[width] duration-300 motion-reduce:transition-none",
        expanded ? EXPANDED_WIDTH : COLLAPSED_WIDTH,
      )}
    >
      {expanded ? (
        <a href={toHref("/arguments")} onClick={() => onNavigate?.("/arguments")} className="flex items-center">
          <BrandLockup variant="compact" />
        </a>
      ) : (
        <a
          href={toHref("/arguments")}
          aria-label="Citations Needed"
          title="Citations Needed"
          onClick={() => onNavigate?.("/arguments")}
          className="flex h-10 w-full items-center justify-center"
        >
          <BrandMark size={24} />
        </a>
      )}

      <div className="flex flex-col gap-2">
        {expanded ? (
          <div className="px-2.5 text-[10px] font-bold tracking-[1.2px] text-parchment-muted-ink">WORKSPACE</div>
        ) : null}
        <nav aria-label="Main" className="flex flex-col gap-1">
          {NAV_DESTINATIONS.map((d) => {
            const Icon = DESTINATION_ICONS[d.id]
            const count = countFor(d.id)
            return (
              <a
                key={d.id}
                href={toHref(d.href)}
                aria-current={current === d.id ? "page" : undefined}
                aria-label={expanded ? undefined : d.label}
                title={expanded ? undefined : d.label}
                onClick={() => onNavigate?.(d.href)}
                className={cn(linkClass, expanded ? "gap-2.5 px-2.5" : "justify-center", current === d.id ? currentLinkClass : otherLinkClass)}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {expanded ? d.label : null}
                {expanded && count !== null ? (
                  <span className="ml-auto rounded-[4px] bg-parchment-count-wash px-1.5 py-[3px] text-[11px] font-semibold text-parchment-accent group-hover:bg-parchment-selected-wash">
                    {count}
                  </span>
                ) : null}
              </a>
            )
          })}
        </nav>
      </div>

      <div className="mt-auto flex flex-col gap-2.5">
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
          title={expanded ? undefined : "Expand sidebar"}
          onClick={() => {
            const next = !collapsed
            setCollapsed(next)
            if (defaultCollapsed === undefined) writeSidebarCollapsed(next)
          }}
          className={cn(toggleClass, expanded ? "gap-2.5 px-2.5" : "justify-center")}
        >
          {expanded ? (
            <PanelLeftClose className="size-4 shrink-0" aria-hidden="true" />
          ) : (
            <PanelLeftOpen className="size-4 shrink-0" aria-hidden="true" />
          )}
          {expanded ? "Collapse sidebar" : null}
        </button>
        <div role="separator" className="h-px bg-parchment-rule" />
        <AccountMenu layout={expanded ? "labelled" : "avatar"} onNavigate={onNavigate} onSignOut={onSignOut} toHref={toHref} />
      </div>
    </aside>
  )
}
