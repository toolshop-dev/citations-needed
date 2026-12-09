type FallbackSearchListProps = {
  queries: string[]
}

export function FallbackSearchList({ queries }: FallbackSearchListProps) {
  return (
    <section className="flex flex-col gap-2 text-[13px]">
      <h3 className="font-semibold text-parchment-ink">Try these searches by hand</h3>
      <ul className="flex list-disc flex-col gap-1 pl-5">
        {queries.map((query) => (
          <li key={query}>
            <a
              className="text-parchment-accent underline underline-offset-2"
              href={`https://www.google.com/search?q=${encodeURIComponent(query)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {query}
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
