type CatalogueHintProps = {
  libraryHref: string
}

export function CatalogueHint({ libraryHref }: CatalogueHintProps) {
  return (
    <p className="text-[13px] text-parchment-muted-ink">
      Results come from the OpenAlex scholarly index. Check your own access by searching{" "}
      <a
        className="text-parchment-accent underline underline-offset-2"
        href={libraryHref}
        target="_blank"
        rel="noopener noreferrer"
      >
        Royal Holloway LibrarySearch
      </a>{" "}
      for these terms.
    </p>
  )
}
