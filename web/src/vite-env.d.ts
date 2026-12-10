/// <reference types="vite/client" />

interface ImportMetaEnv {
  // "true" shows the debug source lines (see lib/debug.ts). Unset or any other value hides them.
  readonly VITE_DEBUG_SOURCES?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
