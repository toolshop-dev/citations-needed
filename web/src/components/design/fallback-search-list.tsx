type FallbackSearchListProps = {
  // The note that explains a thin result set, above the links.
  note?: string
  queries: string[]
}

// The pen's fallback list: the note, then each search as a plain line (not a bulleted list), 8 px apart.
export function FallbackSearchList({ note, queries }: FallbackSearchListProps) {
  return (
    <section className="flex flex-col gap-2">
      {note ? <p className="text-[14px] font-semibold text-parchment-ink">{note}</p> : null}
      {queries.map((query) => (
        <a
          key={query}
          className="text-[13px] text-parchment-accent"
          href={`https://www.google.com/search?q=${encodeURIComponent(query)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          {query}
          <span aria-hidden="true"> ↗</span>
        </a>
      ))}
    </section>
  )
}
