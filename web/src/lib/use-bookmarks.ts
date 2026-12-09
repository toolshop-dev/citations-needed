import { useCallback, useEffect, useState } from "react"
import { type BookmarkRecord, listBookmarks } from "@/lib/api"

// The signed-in owner's bookmarks, shared by the header count and the screens that change them.
export function useBookmarks() {
  const [version, setVersion] = useState(0)
  const [state, setState] = useState<{ status: "loading" | "ready" | "error"; items: BookmarkRecord[] }>({
    status: "loading",
    items: [],
  })

  useEffect(() => {
    let active = true
    listBookmarks().then(
      (items) => {
        if (active) setState({ status: "ready", items })
      },
      () => {
        if (active) setState((s) => ({ ...s, status: "error" }))
      },
    )
    return () => {
      active = false
    }
  }, [version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  return { ...state, reload }
}
