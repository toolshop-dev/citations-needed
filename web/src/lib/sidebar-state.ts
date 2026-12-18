// The sidebar's collapsed state, kept in localStorage so it survives a reload.
// Storage can be unavailable (privacy modes, disabled cookies), so every access is guarded.
export const SIDEBAR_STORAGE_KEY = "citations-needed.sidebar"

const COLLAPSED = "collapsed"
const EXPANDED = "expanded"

// Only the exact value "collapsed" reads as collapsed. Missing, invalid or unreadable storage falls back to expanded.
export function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === COLLAPSED
  } catch {
    return false
  }
}

export function writeSidebarCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? COLLAPSED : EXPANDED)
  } catch {
    // Storage is unavailable; the sidebar still works for this visit.
  }
}
