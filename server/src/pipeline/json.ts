// Models often wrap JSON in prose. Take the text from the first { to the last }.
export function extractJson(text: string): unknown {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end < start) throw new Error('the response had no JSON in it')
  return JSON.parse(text.slice(start, end + 1))
}
