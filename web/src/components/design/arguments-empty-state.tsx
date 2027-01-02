import type { LucideIcon } from "lucide-react"

// The empty state for the Arguments home, the All arguments list and Bookmarks. A collection state has an icon tile, a
// heading, guidance and one action. The home's empty state (pen F0fcCu, ybRpQ) is the heading and guidance only, so it
// passes no icon and no action. The action is a button when it has onClick, and a link when it has href.
export type ArgumentsEmptyAction = { label: string; onClick?: () => void } | { label: string; href: string }

type ArgumentsEmptyStateProps = {
  icon?: LucideIcon
  title: string
  guidance: string
  action?: ArgumentsEmptyAction
  titleSize: "home" | "list"
}

const actionClasses =
  "inline-flex items-center rounded-[5px] bg-parchment-accent px-4 py-3 text-[13px] font-semibold text-parchment-sheet"

export function ArgumentsEmptyState({ icon: Icon, title, guidance, action, titleSize }: ArgumentsEmptyStateProps) {
  // The collection (list) state is centred in a 440 px column (pen Empty State · Collection, z5EUm). The home's is not.
  const collection = titleSize === "list"
  return (
    <div
      data-slot="empty-state"
      className={`flex flex-col gap-[14px] ${collection ? "w-full max-w-[440px] items-center self-center text-center" : "items-start"}`}
    >
      {Icon ? (
        <div data-slot="empty-state-tile" className="flex h-[52px] w-[52px] items-center justify-center rounded-[8px] bg-parchment-active-wash">
          <Icon aria-hidden="true" className="size-[23px] text-parchment-accent" />
        </div>
      ) : null}
      <div className={`flex flex-col gap-[6px] ${collection ? "w-full" : ""}`}>
        <h2
          className={`font-heading font-medium leading-[1.08] text-parchment-ink ${titleSize === "home" ? "text-[21px]" : "text-[27px] md:text-[30px]"}`}
        >
          {title}
        </h2>
        <p className="font-sans text-[14px] leading-[1.5] text-parchment-muted-ink">{guidance}</p>
      </div>
      {action ? (
        "href" in action ? (
          <a href={action.href} className={actionClasses}>
            {action.label}
          </a>
        ) : (
          <button type="button" onClick={action.onClick} className={actionClasses}>
            {action.label}
          </button>
        )
      ) : null}
    </div>
  )
}
