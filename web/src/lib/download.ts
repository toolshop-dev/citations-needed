// Saves data as an indented JSON file through the browser's own download.
export function downloadJson(filename: string, data: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }))
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  // Revoked after the click has been handled, so the browser has started reading the file.
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
