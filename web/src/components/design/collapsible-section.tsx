import { useId, type ReactNode } from "react"
import { Collapsible } from "@base-ui/react/collapsible"
import { ChevronDownIcon } from "lucide-react"
import { cn } from "@/lib/utils"

type CollapsibleSectionProps = {
  title: string
  children: ReactNode
  defaultOpen?: boolean
  className?: string
}

export function CollapsibleSection({ title, children, defaultOpen = false, className }: CollapsibleSectionProps) {
  // Base UI drops aria-controls while the panel is unmounted, so the id is set here.
  const panelId = useId()
  return (
    <Collapsible.Root defaultOpen={defaultOpen} className={cn("flex w-full flex-col", className)}>
      <Collapsible.Trigger aria-controls={panelId} className="group flex w-full items-center justify-between gap-2 rounded-[var(--radius)] px-1 py-2 text-left text-sm font-semibold text-parchment-accent hover:bg-accent">
        {title}
        <ChevronDownIcon className="size-[15px] transition-transform group-data-[panel-open]:rotate-180" />
      </Collapsible.Trigger>
      <Collapsible.Panel id={panelId} className="flex flex-col gap-2 pt-1 text-sm text-parchment-accent">
        {children}
      </Collapsible.Panel>
    </Collapsible.Root>
  )
}
