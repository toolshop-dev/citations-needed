// Selects part of one text node, as a drag over it would, so a test can read the selection the way the page does.
export function selectText(node: Node, from: number, to: number): void {
  const range = document.createRange()
  range.setStart(node, from)
  range.setEnd(node, to)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
}

// Clears the selection, so one test's selection does not leak into the next.
export function clearSelection(): void {
  window.getSelection()?.removeAllRanges()
}
