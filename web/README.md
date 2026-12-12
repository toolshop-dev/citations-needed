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
