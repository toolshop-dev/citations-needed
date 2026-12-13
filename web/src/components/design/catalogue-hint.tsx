type CatalogueHintProps = {
  libraryHref: string
}

export function CatalogueHint({ libraryHref }: CatalogueHintProps) {
  return (
    <p className="text-[12px] text-parchment-muted-ink">
      Results come from the OpenAlex scholarly index. Check your own access by searching{" "}
      <a
        className="text-[12px] font-semibold text-parchment-accent"
        href={libraryHref}
        target="_blank"
        rel="noopener noreferrer"
      >
        Royal Holloway LibrarySearch
        <span aria-hidden="true"> ↗</span>
      </a>{" "}
      for these terms.
    </p>
  )
}
