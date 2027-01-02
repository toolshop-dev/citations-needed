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
  // Bottom padding (shell, source column, split). The workspace's two columns take WORKSPACE_BOTTOM, the one place the
  // workspace's bottom spacing is set.
  bottom?: number
  // Desktop: the column fills the viewport below the header when its content is shorter (min-h-dvh from fillAt). A minimum,
  // so taller content still grows it.
  fill?: boolean
  // The breakpoint the fill starts at. The argument workspace (split and source column) stacks below lg, so it fills from
  // lg and does not leave an empty viewport above the stacked claims; the not-found page fills from md.
  fillAt?: "md" | "lg"
  // Column only: the column's children are centred across it (items-center, text-center). With fill, on desktop they are
  // centred down the viewport too (md:justify-center).
  center?: boolean
  // Side padding on each side. Split: the claim workspace's inline path (desktop); the dialog path has none. Source
  // column: desktop only, so the phone stack keeps the shell's 20 px and no inset.
  inset?: number
  // Column only: side padding below md, for a column on a route whose shell has none (layoutClasses' bleed option).
  phoneSide?: number
  // Width as a share of the workspace row, in percent (a container query unit, so the column scales with the row). Set on
  // the source column (its share of the split row) and the visible track (its share while the pane is open).
  share?: number
  // split only: the reading pane's share of the row, and the most it takes (its pen width at 1440 px).
  paneShare?: number
  paneMax?: number
}

// The argument workspace's bottom padding, in px: the source column's and the claims split's. The argument route's shell
// adds none (see layoutClasses' flush option), so this is the only bottom spacing the workspace gets.
export const WORKSPACE_BOTTOM = 32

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
  // All arguments is full-bleed, as the bookmarks page is: the masthead and the content each carry their own sides
  // (20 px phone, 40 px desktop), so the masthead's rule runs edge to edge.
  listColumn: {
    kind: "column",
    width: null,
    sideCap: null,
    top: null,
    gap: { phone: 0, desktop: 0 },
    penFrames: ["Desktop Layout · Full-width list (M04Y1p)", "Arguments · List · Phone (XfrS4)"],
  },
  // The Arguments home (pen AwZsr desktop, k5udzz phone): the composer and recent list in a fixed 760 px track, centred in
  // the content area. Phone takes the full width inside the shell's 20 px sides, as the list does.
  homeColumn: {
    kind: "column",
    width: 760,
    sideCap: 40,
    top: { phone: 16, desktop: 20 },
    gap: { phone: 28, desktop: 38 },
    phoneSide: 20,
    penFrames: ["Arguments · Home · Desktop (AwZsr)", "Arguments · Home · Phone (k5udzz)"],
  },
  formColumn: {
    kind: "column",
    width: null,
    sideCap: 40,
    top: { phone: 28, desktop: 24 },
    gap: { phone: 22, desktop: 12 },
    penFrames: ["Desktop Layout · Full-width list (M04Y1p)", "New Argument · draft · Phone (CpZEn)"],
  },
  // The bookmarks page is full-bleed in the pen: the masthead and the list each carry their own 40 px side padding, so
  // the column has no side cap, no top padding and no gap of its own.
  bookmarksColumn: {
    kind: "column",
    width: null,
    sideCap: null,
    top: null,
    gap: { phone: 0, desktop: 0 },
    penFrames: ["Bookmarks · selected · Desktop (xiPHw)", "Bookmarks · list · Phone (BCwSg)"],
  },
  // Full-bleed, as listColumn is: the masthead and the rows carry their own sides.
  settingsColumn: {
    kind: "column",
    width: null,
    sideCap: null,
    top: null,
    gap: { phone: 0, desktop: 0 },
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
  // The not-found page (pen frame BNQbn): the heading, the line and the link, stacked and centred. On desktop the column
  // fills the viewport and centres the stack down it, as the pen's frame does. Phone starts it under the shell's top padding.
  notFound: {
    kind: "column",
    width: null,
    sideCap: null,
    top: { phone: 28, desktop: 0 },
    gap: { phone: 16, desktop: 16 },
    fill: true,
    center: true,
    penFrames: ["Not found (404) reference (BNQbn)"],
  },
  // The claim workspace beside the source column (desktop inline) or the phone reading page, which replaces it while a reading is open. The split
  // padding is the claims in Argument Workspace (HSSc8): [28, 28, 32, 28], gap 15.
  splitWorkspace: {
    kind: "split",
    width: null,
    sideCap: null,
    top: { phone: 28, desktop: 28 },
    gap: { phone: 16, desktop: 15 },
    inset: 28,
    bottom: WORKSPACE_BOTTOM,
    fill: true,
    fillAt: "lg",
    paneShare: 35,
    paneMax: 476,
    penFrames: [
      "Argument Workspace · Source and claims (HSSc8): Claims foreground ZUfMd",
      "Reading · Source overlay · Desktop (UhWnC): split workspace z2WWr, Claims foreground J2o9KI, reading pane U9Fzh",
      "Desktop Layout · Source and claims (XFpTQ), Source overlay and reading (WAyDY)",
      "Argument · Reading results · Phone (PMhbh): claim workspace in the reading dialog",
    ],
  },
  // Source column of the split workspace: half the row (the pen's 684 px of 1368 px at 1440 px), with the source
  // arguments' padding [22, 32, 32, 32] and gap 18 from Argument Workspace (HSSc8). The pen's right padding is 28; this
  // uses 32 on both sides. On phone it stacks above the claims with no side inset.
  sourceColumn: {
    kind: "column",
    width: null,
    share: 50,
    sideCap: null,
    top: { phone: 20, desktop: 22 },
    gap: { phone: 18, desktop: 18 },
    inset: 32,
    bottom: WORKSPACE_BOTTOM,
    fill: true,
    fillAt: "lg",
    penFrames: [
      "Argument Workspace · Source and claims (HSSc8): Source arguments AvoHz/SXuAK",
      "Reading · Source overlay · Desktop (UhWnC): Source arguments WFKLE",
      "Argument · Reading results · Phone (PMhbh): top 20",
    ],
  },
  // Visible track beside the reading pane in the source overlay: the source column clipped to its left third (the pen's
  // 446 px of 1368 px). The source column keeps its half-row width inside the track, so its text does not reflow.
  sourceVisibleTrack: {
    kind: "column",
    width: null,
    share: 33,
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
  if (layout.share !== undefined) return Math.round(((frame - SIDEBAR_WIDTH[sidebar]) * layout.share) / 100)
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
  // shell; md:pb-0 is the argument route's flush shell (the workspace's own bottom spacing reaches the desktop edge)
  "mx-auto", "flex", "box-content", "flex-col", "gap-6", "max-md:px-5", "md:px-0", "pb-9", "md:pb-0",
  // listColumn, formColumn, bookmarksColumn, settingsColumn, textPage
  // homeColumn: the fixed 760 px track on desktop
  "md:w-[760px]",
  "gap-4", "gap-3", "pt-6", "pt-5", "max-md:pt-[28px]", "max-md:pt-5", "max-md:pt-4", "max-md:gap-[22px]", "gap-[38px]", "max-md:gap-[28px]",
  // md:w-full is written as a literal because columnClasses() emits it from a string built at runtime. It keeps a
  // centred column at the content column's width instead of shrinking it to its content.
  "md:mx-auto", "md:w-full", "md:max-w-[calc(100%-80px)]",
  // sourceColumn (half the row, with the pen's padding), sourceVisibleTrack (a third of the row)
  "gap-[18px]", "pt-[22px]", "max-md:pt-5", "lg:w-[50cqw]", "lg:w-[33cqw]", "md:px-8", "pb-8", "gap-0",
  // splitWorkspace: the inline claim workspace (paper, rule), the phone claim workspace
  "gap-[15px]", "px-[28px]", "pt-[28px]", "min-w-0", "lg:min-w-[360px]", "flex-1", "gap-4", "bg-parchment-paper", "border-l",
  // the claims' shadow, shown while the reading pane is open
  "lg:shadow-[-6px_0_16px_#33251720]",
  // the split and the source column fill the viewport below the header on desktop (a minimum height)
  "lg:min-h-dvh",
  // notFound fills the viewport from md, and its stack is centred across the column and down the viewport (pt-0 is its desktop top)
  "md:min-h-dvh", "items-center", "text-center", "md:justify-center", "pt-0",
  // the reading row's pane and its slot (open and closed): the pane's share of the row, its cap, the closed slot, and the
  // slot and panel stretching to the row's height
  "lg:w-[35cqw]", "lg:max-w-[476px]", "shrink-0", "lg:w-0", "lg:shrink-0", "lg:overflow-hidden", "lg:self-stretch", "lg:h-full",
  "border-parchment-rule",
] as const

export type LayoutOptions = {
  // shell only: drop the 1240 px max width (the argument route, whose content is 1368 px at 1440 px).
  wide?: boolean
  // shell only: no bottom padding at md and up (md:pb-0). The argument route uses it: its workspace sets its own bottom spacing.
  flush?: boolean
  // shell only: no side padding on phone either. For routes whose page pads itself, so a masthead's rule reaches the edges.
  bleed?: boolean
  // split only: inline beside the source column on desktop, or the phone reading page (not a dialog) on phone.
  presentation?: "inline" | "dialog"
  // split only: the classes of the pane's wrapper ("pane"), or of the pane slot beside the claims ("slot", with open).
  // column only: the closed source track, the column's width as a flex item ("track").
  part?: "pane" | "slot" | "track"
  open?: boolean
}

function shellClasses(l: PageLayout, options: LayoutOptions): string {
  return [
    "mx-auto flex box-content",
    options.wide || l.maxWidth == null ? null : `max-w-[${l.maxWidth}px]`,
    "flex-col",
    spacing("gap", l.gap.desktop),
    options.bleed ? null : `max-md:${spacing("px", l.side!.phone)}`,
    `md:${spacing("px", l.side!.desktop)}`,
    spacing("pb", l.bottom!),
    // flush (the argument route): the padding stays on phone and goes at md and up, where the columns reach the edge.
    options.flush ? "md:pb-0" : null,
  ]
    .filter(Boolean)
    .join(" ")
}

function columnClasses(l: PageLayout): string {
  const out = ["flex flex-col", spacing("gap", l.gap.desktop)]
  if (l.top) {
    out.push(spacing("pt", l.top.desktop))
    if (l.top.phone !== l.top.desktop) out.push(`max-md:${spacing("pt", l.top.phone)}`)
  }
  if (l.gap.phone !== l.gap.desktop) out.push(`max-md:${spacing("gap", l.gap.phone)}`)
  if (l.sideCap !== null) out.push("md:mx-auto")
  // A column with a side cap and no fixed width fills the content column. Without md:w-full it is a centred flex-col
  // child (md:mx-auto turns off stretch), so it shrinks to fit its content.
  if (l.share !== undefined) out.push(`lg:w-[${l.share}cqw]`)
  else if (l.width !== null) out.push(`md:w-[${l.width}px]`)
  else if (l.sideCap !== null) out.push("md:w-full")
  if (l.sideCap !== null) out.push(`md:max-w-[calc(100%-${2 * l.sideCap}px)]`)
  if (l.fill) out.push(`${l.fillAt ?? "md"}:min-h-dvh`)
  if (l.center) out.push("items-center text-center")
  if (l.center && l.fill) out.push("md:justify-center")
  if (l.inset !== undefined) out.push(`md:${spacing("px", l.inset)}`)
  if (l.bottom !== undefined) out.push(spacing("pb", l.bottom))
  if (l.phoneSide !== undefined) out.push(`max-md:${spacing("px", l.phoneSide)}`)
  return out.join(" ")
}

// The claims' shadow falls onto the source track while the pane is open (the pen's outer shadow, offset -6 px, blur 16).
const CLAIMS_SHADOW_OPEN = "lg:shadow-[-6px_0_16px_#33251720]"

function splitClasses(l: PageLayout, options: LayoutOptions): string {
  // The pane and its slot take the same share of the row, so the slot's width animation and the pane's width agree.
  const paneShare = `lg:w-[${l.paneShare}cqw]`
  const fill = l.fill ? ` ${l.fillAt ?? "md"}:min-h-dvh` : ""
  // The panel fills the slot's height on desktop, so its left rule runs the full row.
  if (options.part === "pane") return `${paneShare} lg:max-w-[${l.paneMax}px] lg:h-full shrink-0 border-l border-parchment-rule`
  // The slot reserves the pane's width when open and 0 when closed, so the claims move with it.
  // The cap stays on the closed slot too, so the slot's width never exceeds the pane's cap while it animates.
  // The slot stretches to the row's height, so the pane has a full-height column to fill.
  if (options.part === "slot") return `${options.open ? paneShare : "lg:w-0"} lg:max-w-[${l.paneMax}px] lg:shrink-0 lg:self-stretch lg:overflow-hidden`
  if (options.presentation === "dialog") return `flex min-w-0 flex-1 flex-col ${spacing("gap", l.gap.phone)}`
  // The claims sit on the paper with a rule on their left; the shadow appears only while the pane is open.
  return [
    `flex min-w-0 lg:min-w-[360px] flex-1 flex-col ${spacing("gap", l.gap.desktop)} ${spacing("px", l.inset!)} ${spacing("pt", l.top!.desktop)} ${spacing("pb", l.bottom!)}${fill}`,
    "bg-parchment-paper border-l border-parchment-rule",
    options.open ? CLAIMS_SHADOW_OPEN : null,
  ]
    .filter(Boolean)
    .join(" ")
}

// The class string a page uses for the named layout. Column layouts take no options.
export function layoutClasses(name: LayoutName, options: LayoutOptions = {}): string {
  const layout: PageLayout = pageLayouts[name]
  if (layout.kind === "shell") return shellClasses(layout, options)
  if (layout.kind === "split") return splitClasses(layout, options)
  if (options.part === "track" && layout.share !== undefined) return `lg:w-[${layout.share}cqw] lg:shrink-0`
  return columnClasses(layout)
}
