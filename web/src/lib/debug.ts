// Debug status lines (where a model reply came from, and when) are hidden from users.
// Set VITE_DEBUG_SOURCES=true in web/.env.local to show them while developing.
export const SHOW_DEBUG_SOURCES = import.meta.env.VITE_DEBUG_SOURCES === "true"
