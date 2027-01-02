import { useId, type ReactNode } from "react"
import { Collapsible } from "@base-ui/react/collapsible"
import { ChevronDownIcon } from "lucide-react"
import { cn } from "@/lib/utils"

type CollapsibleSectionProps = {
  title: string
  children: ReactNode
  defaultOpen?: boolean
  className?: string
  // "provenance" sets a 13 px trigger with a leading › that turns to ⌃ when open, and no chevron. The default is unchanged.
  variant?: "default" | "provenance"
}

export function CollapsibleSection({ title, children, defaultOpen = false, className, variant = "default" }: CollapsibleSectionProps) {
  // Base UI drops aria-controls while the panel is unmounted, so the id is set here.
  const panelId = useId()
  const provenance = variant === "provenance"
  return (
    <Collapsible.Root defaultOpen={defaultOpen} className={cn("flex w-full flex-col", className)}>
      <Collapsible.Trigger
        aria-controls={panelId}
        className={cn(
          "group flex w-full items-center justify-between gap-2 rounded-[var(--radius)] text-left font-semibold text-parchment-accent hover:bg-accent",
          provenance ? "px-0 py-1.5 text-[13px]" : "px-1 py-2 text-sm",
        )}
      >
        {provenance ? (
          <span>
            <span aria-hidden="true" className="mr-1 group-data-[panel-open]:hidden">›</span>
            <span aria-hidden="true" className="mr-1 hidden group-data-[panel-open]:inline">⌃</span>
            {title}
          </span>
        ) : (
          title
        )}
        {provenance ? null : <ChevronDownIcon className="size-[15px] transition-transform group-data-[panel-open]:rotate-180" />}
      </Collapsible.Trigger>
      <Collapsible.Panel id={panelId} className="flex flex-col gap-2 pt-1 text-sm text-parchment-accent">
        {children}
      </Collapsible.Panel>
    </Collapsible.Root>
  )
}
