// Every page's layout values, in one place. A page asks for a layout by name with layoutClasses(name) and does not
// write the layout's classes itself. To add a layout from a pen extraction, see the "Page layouts" section of
// web/README.md.
//
// Units are px. `phone` values apply below the md breakpoint (max-md), `desktop` values from md up. Padding and gap
// values map onto Tailwind's spacing scale where the build already uses a token for that value (for example 24 is
// `6`); any other value is written as an arbitrary value (for example 28 is `[28px]`).

type Spacing = { phone: number; desktop: number }

export type PageLayout = {
  kind: "shell" | "column" | "split"
  // Desktop column width, in px. null: no fixed width. The layout takes the content column beside the sidebar (see
  // contentWidth).
  width: number | null
  // Desktop side padding of the column, on each side. The column's max width is the frame minus twice this. null: no cap.
  sideCap: number | null
  // padding-top. null: the layout sets no top padding.
  top: Spacing | null
  // gap between the layout's children.
  gap: Spacing
  // Pen frames this layout was read from, for traceability. Names, with node ids where the pen gives them.
  penFrames: readonly string[]
  // shell only: the frame's max width, its side padding and its bottom padding. null max width: the shell fills its
  // column (the content column beside the sidebar).
  maxWidth?: number | null
  side?: Spacing
  bottom?: number
  // split only: the claim workspace's side padding (desktop, inline), its bottom padding, and the reading pane's width.
  inset?: number
  paneWidth?: number
}

export const pageLayouts = {
  pageShell: {
    kind: "shell",
    width: null,
    sideCap: null,
    top: null,
    gap: { phone: 24, desktop: 24 },
    maxWidth: null,
    side: { phone: 20, desktop: 0 },
    bottom: 36,
    penFrames: [
      "Desktop Layout · Full-width list (M04Y1p), List + detail (fOUJ1), Source and claims (XFpTQ), Source overlay and reading (WAyDY)",
      "Every phone content area: XfrS4, cmY77, BCwSg, PMhbh, AgZew",
    ],
  },
  listColumn: {
    kind: "column",
    width: null,
    sideCap: 40,
    top: { phone: 28, desktop: 24 },
    gap: { phone: 22, desktop: 16 },
    penFrames: ["Desktop Layout · Full-width list (M04Y1p)", "Arguments · List · Phone (XfrS4)"],
  },
  formColumn: {
    kind: "column",
    width: null,
    sideCap: 40,
    top: { phone: 28, desktop: 24 },
    gap: { phone: 22, desktop: 12 },
    penFrames: ["Desktop Layout · Full-width list (M04Y1p)", "New Argument · draft · Phone (CpZEn)"],
  },
  bookmarksColumn: {
    kind: "column",
    width: null,
    sideCap: 40,
    top: { phone: 24, desktop: 24 },
    gap: { phone: 20, desktop: 16 },
    penFrames: ["Desktop Layout · Full-width list (M04Y1p)", "Bookmarks · list · Phone (BCwSg)"],
  },
  settingsColumn: {
    kind: "column",
    width: null,
    sideCap: 40,
    top: { phone: 24, desktop: 24 },
    gap: { phone: 20, desktop: 20 },
    penFrames: ["Desktop Layout · Full-width list (M04Y1p)", "Settings · Phone (cmY77)"],
  },
  // Full-width text pages (the not-found paragraph, the work article). No pen frame: the side cap is the 40 px the
  // fixed columns use, and the top and gap match the work page's pt-6 and gap-6.
  textPage: {
    kind: "column",
    width: null,
    sideCap: 40,
    top: { phone: 24, desktop: 24 },
    gap: { phone: 24, desktop: 24 },
    penFrames: [],
  },
  argumentWithPaneClosed: {
    kind: "column",
    width: null,
    sideCap: 40,
    top: { phone: 20, desktop: 24 },
    gap: { phone: 24, desktop: 24 },
    penFrames: ["Desktop Layout · List + detail (fOUJ1)", "Argument · found · Phone (AgZew)"],
  },
  argumentWithPaneOpen: {
    kind: "column",
    width: null,
    sideCap: null,
    top: { phone: 20, desktop: 24 },
    gap: { phone: 24, desktop: 24 },
    penFrames: [
      "Reading · Source overlay · Desktop (UhWnC): claims and reading pane",
      "Argument · Reading results · Phone (PMhbh)",
    ],
  },
  splitWorkspace: {
    kind: "split",
    width: null,
    sideCap: null,
    top: { phone: 24, desktop: 24 },
    gap: { phone: 16, desktop: 15 },
    inset: 32,
    bottom: 40,
    paneWidth: 476,
    penFrames: [
      "Desktop Layout · Source and claims (XFpTQ), Source overlay and reading (WAyDY)",
      "Reading · Source overlay · Desktop (UhWnC): split workspace z2WWr, reading pane U9Fzh",
      "Argument · Reading results · Phone (PMhbh): claim workspace in the reading dialog",
    ],
  },
  // Source column of the split workspace, from the Argument Workspace and Reading frames: 684 px in the closed state.
  // Not yet used by a page: #117 wires it into the Argument page.
  sourceColumn: {
    kind: "column",
    width: 684,
    sideCap: null,
    top: null,
    gap: { phone: 0, desktop: 0 },
    penFrames: [
      "Argument Workspace · Source and claims (HSSc8): Source arguments AvoHz/SXuAK",
      "Reading · Source overlay · Desktop (UhWnC): Source arguments WFKLE",
    ],
  },
  // Visible track beside the reading pane in the source overlay. Not yet used by a page.
  sourceVisibleTrack: {
    kind: "column",
    width: 446,
    sideCap: null,
    top: null,
    gap: { phone: 0, desktop: 0 },
    penFrames: ["Reading · Source overlay · Desktop (UhWnC): split workspace z2WWr, Source visible track p3OXVY"],
  },
} as const satisfies Record<string, PageLayout>

export type LayoutName = keyof typeof pageLayouts

// The sidebar's desktop width, in px, in each state. The sidebar is a flex sibling of the content column (app-sidebar.tsx).
export const SIDEBAR_WIDTH = { expanded: 248, collapsed: 72 } as const
export type SidebarState = keyof typeof SIDEBAR_WIDTH

// The desktop width, in px, of a layout's content column in a frame of the given width, beside the sidebar in the given
// state. A layout with a fixed width returns that width. Otherwise the layout takes the frame less the sidebar, less its
// side cap on each side.
export function contentWidth(name: LayoutName, { frame, sidebar }: { frame: number; sidebar: SidebarState }): number {
  const layout: PageLayout = pageLayouts[name]
  if (layout.width !== null) return layout.width
  return frame - SIDEBAR_WIDTH[sidebar] - 2 * (layout.sideCap ?? 0)
}

// Tailwind spacing tokens the build uses, keyed by px. Any other px is written as an arbitrary value.
const SPACING_TOKEN: Record<number, string> = { 0: "0", 12: "3", 16: "4", 20: "5", 24: "6", 32: "8", 36: "9", 40: "10" }

const spacing = (prefix: string, px: number) =>
  SPACING_TOKEN[px] !== undefined ? `${prefix}-${SPACING_TOKEN[px]}` : `${prefix}-[${px}px]`

// Every class token layoutClasses can emit, written out as literals. Tailwind v4 generates a utility only when its class
// name appears as literal text in a source file, and the helper below builds its strings at runtime. A layout added to
// pageLayouts must add its tokens here too: page-layouts.test.tsx fails when a token is missing or unused.
export const EMITTED_LAYOUT_CLASSES = [
  // shell
  "mx-auto", "flex", "box-content", "flex-col", "gap-6", "max-md:px-5", "md:px-0", "pb-9",
  // listColumn, formColumn, bookmarksColumn, settingsColumn, argumentWithPaneClosed, argumentWithPaneOpen
  "gap-4", "gap-3", "gap-5", "pt-6", "max-md:pt-[28px]", "max-md:pt-5", "max-md:gap-[22px]", "max-md:gap-5",
  // md:w-full is written as a literal because columnClasses() emits it from a string built at runtime. It keeps a
  // centred column at the content column's width instead of shrinking it to its content.
  "md:mx-auto", "md:w-full", "md:max-w-[calc(100%-80px)]",
  // sourceColumn, sourceVisibleTrack
  "gap-0", "md:w-[684px]", "md:w-[446px]",
  // splitWorkspace: inline claim workspace, dialog, and the reading pane
  "min-w-0", "flex-1", "gap-[15px]", "px-8", "pb-10", "w-[476px]", "shrink-0", "border-l", "border-parchment-rule",
] as const

export type LayoutOptions = {
  // split only: whether the reading pane is open.
  paneOpen?: boolean
  // split only: inline beside the tree on desktop, or the full-screen dialog on phone.
  presentation?: "inline" | "dialog"
  // split only: the classes of the pane's wrapper rather than the claim workspace.
  part?: "pane"
}

function shellClasses(l: PageLayout): string {
  return [
    "mx-auto flex box-content",
    ...(l.maxWidth == null ? [] : [`max-w-[${l.maxWidth}px]`]),
    "flex-col",
    spacing("gap", l.gap.desktop),
    `max-md:${spacing("px", l.side!.phone)}`,
    `md:${spacing("px", l.side!.desktop)}`,
    spacing("pb", l.bottom!),
  ].join(" ")
}

function columnClasses(l: PageLayout): string {
  const out = ["flex flex-col", spacing("gap", l.gap.desktop)]
  if (l.top) {
    out.push(spacing("pt", l.top.desktop))
    if (l.top.phone !== l.top.desktop) out.push(`max-md:${spacing("pt", l.top.phone)}`)
  }
  if (l.gap.phone !== l.gap.desktop) out.push(`max-md:${spacing("gap", l.gap.phone)}`)
  if (l.width !== null || l.sideCap !== null) out.push("md:mx-auto")
  // A column with a side cap and no fixed width fills the content column. Without md:w-full it is a centred flex-col child
  // (md:mx-auto turns off stretch), so it shrinks to fit its content.
  if (l.width !== null) out.push(`md:w-[${l.width}px]`)
  else if (l.sideCap !== null) out.push("md:w-full")
  if (l.sideCap !== null) out.push(`md:max-w-[calc(100%-${2 * l.sideCap}px)]`)
  return out.join(" ")
}

function splitClasses(l: PageLayout, options: LayoutOptions): string {
  if (options.part === "pane") return `w-[${l.paneWidth}px] shrink-0 border-l border-parchment-rule`
  if (options.presentation === "dialog") return `flex min-w-0 flex-1 flex-col ${spacing("gap", l.gap.phone)}`
  const base = `flex min-w-0 flex-1 flex-col ${spacing("gap", l.gap.desktop)} ${spacing("px", l.inset!)} ${spacing("pt", l.top!.desktop)} ${spacing("pb", l.bottom!)}`
  return options.paneOpen ? base : `${base} md:px-0`
}

// The class string a page uses for the named layout. Column layouts take no options.
export function layoutClasses(name: LayoutName, options: LayoutOptions = {}): string {
  const layout: PageLayout = pageLayouts[name]
  if (layout.kind === "shell") return shellClasses(layout)
  if (layout.kind === "split") return splitClasses(layout, options)
  return columnClasses(layout)
}
