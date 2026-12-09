import { useCallback, useEffect, useState } from "react"

export type Request<T> = { status: "loading" } | { status: "error" } | { status: "ready"; data: T }

// Runs load on mount and whenever deps change, or when retry is called. A result that arrives after
// the request was superseded is dropped.
export function useRequest<T>(load: (signal: AbortSignal) => Promise<T>, deps: readonly unknown[]) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<Request<T>>({ status: "loading" })

  useEffect(() => {
    const controller = new AbortController()
    setState({ status: "loading" })
    load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ status: "ready", data })
      },
      () => {
        if (!controller.signal.aborted) setState({ status: "error" })
      },
    )
    return () => controller.abort()
    // load changes identity on every render, so the caller's deps decide when to reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  return { ...state, retry }
}
