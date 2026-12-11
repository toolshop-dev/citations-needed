// Debug status lines (where a model reply came from, and when) are hidden from users.
// Set VITE_DEBUG_SOURCES=true in web/.env.local to show them while developing.
// The DEV check keeps the flag off in production builds, even if the variable is set at build time.
export const SHOW_DEBUG_SOURCES = import.meta.env.DEV && import.meta.env.VITE_DEBUG_SOURCES === "true"
