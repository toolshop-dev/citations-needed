type FallbackSearchListProps = {
  queries: string[]
}

export function FallbackSearchList({ queries }: FallbackSearchListProps) {
  return (
    <section className="flex flex-col gap-2">
      <ul className="flex list-disc flex-col gap-1 pl-5">
        {queries.map((query) => (
          <li key={query}>
            <a
              className="text-[12px] font-semibold text-parchment-accent"
              href={`https://www.google.com/search?q=${encodeURIComponent(query)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {query}
              <span aria-hidden="true"> ↗</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
