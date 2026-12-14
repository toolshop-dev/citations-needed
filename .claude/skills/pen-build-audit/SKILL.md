---
name: pen-build-audit
description: Compare the Citations Needed pen file with the built web app, surface by surface. Use for a full audit of every screen, or a targeted check of one screen, frame or component. Produces a manifest for each side and a comparison of matches and mismatches. Read-only: never edits the pen or the build.
---

# Pen against build audit

Compare what the pen (`citations-needed.pen`) specifies with what the build (`web/src`) renders, one surface at a time. The pen is the source of truth. A mismatch means the build's source asks for something different from the pen.

## Inputs

Take one of these scopes from the request. If none is given, ask once, and default to a full audit.

- **Full**: every app frame in the pen (40 frames across the Arguments, New Argument, Argument Workspace, Reading, Bookmarks, Settings and Navigation pages). Excludes Design Notes, Design System and Authentication. Authentication is only in scope once its issues are merged.
- **Screen**: one page, for example "Bookmarks", or one or more frames by name or id.
- **Component**: one build component, for example `components/design/claim-row.tsx`, and the pen nodes it implements (look them up by name, for example "Claim row", "Evidence chip").

## Hard rules

- The `.pen` file is encrypted. Read it only through the pencil MCP tools (`get_app_state`, `read_skill`, `execute`). Never `Read`, `Grep` or open it another way.
- Never edit the pen or the build during an audit. Record differences; fixes are separate issues.
- Do not commit. Write outputs under `audit/` and leave them untracked.
- Say when a value is from source, not from a browser. Computed styles were not measured.

## Step 1: Resolve the scope to pen frames

Use the frame map in `audit/build-manifest.txt` (section "PEN FRAME TO BUILD STATE MAP") as the starting point. If the map is missing a frame, find it with `execute`:

```js
(() => { const out = []; for (const p of Pages()) { Get(p.id, (n, c) => { if (c.depth === 1) out.push(p.name + " | " + n.id + " | " + n.name); if (c.depth === 1) c.skipChildren(); }); } return out.join("\n"); })()
```

Record each frame's page, id and name.

## Step 2: Extract the pen side

Run this in the pen's `execute` for the chosen frames. It writes one line per node, outside-in, with resolved instances, and appends to a file under `audit/pen/`. Use `ReadAsset` only after the file exists, and use a fresh `WriteAsset` for the first write:

```js
(() => { const F = (v) => v === undefined || v === null ? "" : (typeof v === "string" ? v : JSON.stringify(v)); const frames = FRAMES; const out = []; for (const [page, id] of frames) { out.push("=== PAGE " + page + " | FRAME " + id); Get(id, (n, c) => { const ind = "  ".repeat(c.depth); const p = [n.type + " \"" + (n.name || "") + "\""]; if (n.width !== undefined) p.push("w=" + F(n.width)); if (n.height !== undefined) p.push("h=" + F(n.height)); if (n.layout) p.push("layout=" + n.layout); if (n.gap !== undefined) p.push("gap=" + F(n.gap)); if (n.padding !== undefined) p.push("pad=" + F(n.padding)); if (n.alignItems) p.push("align=" + n.alignItems); if (n.justifyContent) p.push("justify=" + n.justifyContent); if (n.fill !== undefined) p.push("fill=" + F(n.fill)); if (n.stroke !== undefined) p.push("stroke=" + F(n.stroke) + (n.strokeWidth !== undefined ? " sw=" + F(n.strokeWidth) : "")); if (n.cornerRadius !== undefined) p.push("r=" + F(n.cornerRadius)); if (n.clip) p.push("clip"); if (n.type === "text") { p.push("TEXT " + JSON.stringify((n.content || "").slice(0, 80))); p.push(F(n.fontFamily) + " " + F(n.fontSize) + "/" + F(n.fontWeight)); if (n.lineHeight !== undefined) p.push("lh=" + F(n.lineHeight)); if (n.letterSpacing !== undefined) p.push("ls=" + F(n.letterSpacing)); if (n.textAlign) p.push("ta=" + n.textAlign); } if (n.type === "ref") p.push("ref=" + F(n.ref) + " variant=" + F(n.variant)); out.push(ind + p.join(" | ")); }, {depth: 14, resolveInstances: true}); out.push(""); } const path = "audit/pen/<slug>.txt"; WriteAsset(path, out.join("\n") + "\n"); return "wrote " + out.length + " lines to " + path; })()
```

Replace `<slug>` with a short name for the scope (for example `bookmarks`). Replace `FRAMES` with the frame list, as `[["Page", "frameId"], ...]`. Keep each call to about 12 frames, so the output stays readable.

## Step 3: Extract the build side

For each frame, follow the route in `web/src/App.tsx` to its page, then into each component the page renders. Read the JSX and the Tailwind classes. Resolve each class to its value:

- Font size and weight: `text-[NNpx]`, `text-xs` (12), `text-sm` (14), `text-base` (16), `font-medium` 500, `font-semibold` 600, `font-bold` 700.
- Font family: `font-heading` is Source Serif 4 (`web/src/index.css`, `--font-heading`). `font-sans` and the body are Inter.
- Colour tokens: resolve through `web/src/index.css`. For example `bg-card` is sheet, `border-border` is rule, `bg-primary` is accent, and `hover:bg-accent` is active wash. Use the token table at the top of `audit/build-manifest.txt`.
- Layout: `layoutClasses(...)` values come from `web/src/lib/page-layouts.ts`. `md:` applies from 768px, and `max-md:` below it.
- States: the conditions that pick each state, for example `list.status === "loading"` in `ArgumentsPage.tsx`.

Write the result in the same outside-in format as `audit/build-manifest.txt`. For a Screen or Component scope, write it to `audit/build/<slug>.txt`. For a Full scope, add to `audit/build-manifest.txt`.

Record the copy exactly as written in the source, including punctuation and arrows.

## Step 4: Compare

Compare each pen node with its build element. Check every category below. Skip a category only if the pen node doesn't specify it.

1. **Presence**: does the element exist in the build? Are there extra elements the pen doesn't have?
2. **Copy**: exact text, punctuation and arrows.
3. **Typeface**: family.
4. **Size, weight, line height and letter spacing.**
5. **Colour**: text and icon colour, as a token name.
6. **Background**: the fill, as a token name. Include tints on rows, panels and states.
7. **Border**: stroke colour, width, and which sides.
8. **Radius and padding**: where the pen gives a value.
9. **Gap and alignment**.
10. **Order**: the sequence of children within a block.
11. **States**: each pen state against the build's condition for it. Flag any state the build has no condition for, and any build state the pen has no frame for.

Each row of the comparison is one surface and one category, written as: pen value, build value, match or mismatch, and the source location.

Classify each mismatch:

- **Systematic**: the same value is wrong across many screens, for example a token or a heading font. Name the shared source.
- **Local**: wrong on one element or one screen.
- **Extra**: the build has an element the pen doesn't.
- **Missing**: the pen has an element the build doesn't.
- **Pen-side**: the pen itself looks wrong, for example a literal colour where a variable should be used. Do not count it against the build; flag it for the pen owner.
- **Decision**: the pen and the build disagree, and the choice is not obvious from the docs. Ask the user.

## Step 5: Report

Write the comparison to `audit/comparisons/<YYYY-MM-DD>-<slug>.md` with:

1. Scope, and the frames and components covered.
2. Counts: surfaces checked, matches, mismatches.
3. Systematic mismatches first, with the shared source.
4. Per-screen tables of mismatches, then a short list of matches.
5. Decision items, with the question for the user.
6. What was not checked, and why.

In the chat reply, give the summary and the file path.

## Targeted runs

For a Screen or Component scope, the same five steps apply, limited to those frames or to the pen nodes that use the component. Use the existing manifests when they are current, and check the frame's source file hashes or dates before relying on them. Re-extract when the build has changed since the manifest was written.

## Known limitations

- The build side is read from source. It doesn't capture computed styles, runtime layout or real data.
- Pages fetch data and have no Storybook stories, so their states must be inferred from their conditions.
- The authentication frames are only in scope once their issues are merged.
