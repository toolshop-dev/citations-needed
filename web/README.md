# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

## Storybook

The design-system primitives are previewed in Storybook, with the parchment theme, Inter and Source Serif 4 fonts and the `TooltipProvider` applied as in the app.

- `npm run storybook` starts the dev server at http://localhost:6006
- `npm run build-storybook` writes a static build to `storybook-static/`

Stories live next to their components as `*.stories.tsx`. The accessibility add-on reports missing names and contrast problems in the Accessibility panel; its findings are advisory and do not fail the build.

Tests run with `npm test` (Vitest, jsdom). They mount every story and check that no story throws or logs a console error, and that no colour is hard-coded in the stories or `.storybook/`.

## Debug source lines

The app hides the debug status lines from users: "Fresh call at …" or "From cache, saved …" under the claims summary, the "Plan:" and "Select:" lines in the reading pane, and the "Search again without cache" control. To show them while developing, set `VITE_DEBUG_SOURCES=true` in `web/.env.local` and restart the dev server. The flag works only in `vite` dev, never in builds (`npm run build`, `vite build` or a preview of one): `src/lib/debug.ts` also requires `import.meta.env.DEV`. Any other value, or no value, hides them. The flag is read once in `src/lib/debug.ts`.

`VITE_DEBUG_SOURCES` is deliberately not in the root `.env.example`: it is a web-only dev flag, read from the git-ignored `web/.env.local`.

## Page layouts

Every page's layout values (column widths, side caps, top padding, gaps) live in one map, `pageLayouts` in `src/lib/page-layouts.ts`. Each entry is a named layout. Pages do not write these classes; they call `layoutClasses(name)`, which returns the class string for that layout, for example `<section className={layoutClasses("listColumn")}>`. The split between the claim workspace and the reading pane takes its options: `layoutClasses("splitWorkspace", { presentation })` for the claims, `layoutClasses("splitWorkspace", { part: "pane" })` for the pane, `layoutClasses("splitWorkspace", { part: "slot", open })` for the slot that reserves the pane's width beside the claims, and `layoutClasses("sourceColumn", { part: "track" })` for the closed source track. The argument route's shell takes `layoutClasses("pageShell", { wide: true })`, which drops the 1240 px cap. A route whose page has a masthead takes `bleed: true`, which drops the shell's phone side padding; the page then pads itself, so the masthead's rule runs edge to edge.

Values are in px. The `phone` values apply below the `md` breakpoint (`max-md`), and the `desktop` values from `md` up. `width` is a fixed desktop width (`null` for no fixed width), and `sideCap` is the desktop side padding on each side. `center` centres a column's children across it, and with `fill` on desktop it centres them down the viewport too (the not-found page's `notFound` layout).

A layout's desktop width is its content column beside the sidebar, not a pen value. The sidebar is 248 px expanded and 72 px collapsed (`SIDEBAR_WIDTH`), so `contentWidth(name, { frame, sidebar })` returns the column's width for a frame and a sidebar state. Use `width` only for a piece that has a fixed width in the pen. A piece that must scale with the viewport, such as the split workspace's source column, uses `share` instead: a percentage of the row, emitted as a container query width (`md:w-[50cqw]`), so the row never needs a fixed pixel width or a horizontal scroll.

To add a layout from a pen extraction:

1. Add an entry to `pageLayouts` with a role name (for example `messagesColumn`), `kind: "column"`, the desktop `width`, `sideCap`, `top` and `gap` with `phone` and `desktop` values, and `penFrames` listing the pen frame names it came from.
2. In the page, replace the page's layout classes with `layoutClasses("messagesColumn")`.
3. Add every class token the new layout emits to `EMITTED_LAYOUT_CLASSES` in `src/lib/page-layouts.ts`, written out in full as a quoted literal. Tailwind only generates utilities it finds as literal text, and the helper builds its strings at runtime, so a token missing from that list may not exist in the production CSS.
4. Run `npx vitest run src/lib/page-layouts.test.tsx`. The test fails if a token is missing from the list or the list has a token no layout emits. Add a line for the new layout to the pen-value tests if its numbers are a spec.

Shell values (`pageShell`) and the split (`splitWorkspace`) are edited the same way. Classes that are not layout values (for example a page's inner spacing) stay in the component.
