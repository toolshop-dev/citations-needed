import { defineConfig } from 'vitest/config'

// Each data test starts a PGlite database and applies every migration in a beforeEach. Under parallel
// files that can pass vitest's 10 s default hook timeout, so the hook limit is raised.
export default defineConfig({
  test: {
    hookTimeout: 60_000,
  },
})
