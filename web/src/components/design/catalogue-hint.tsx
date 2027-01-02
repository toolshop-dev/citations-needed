type CatalogueHintProps = {
  libraryHref: string
}

// The pen's catalogue hint (Catalogue and library hint, gap 2): the sentence, then the library link on its own line.
export function CatalogueHint({ libraryHref }: CatalogueHintProps) {
  return (
    <div className="flex flex-col gap-0.5">
      <p className="text-[12px] text-parchment-muted-ink">
        Results come from the OpenAlex scholarly index. To check access, search for the work or terms in:
      </p>
      <a
        className="text-[12px] font-semibold text-parchment-accent"
        href={libraryHref}
        target="_blank"
        rel="noopener noreferrer"
      >
        Royal Holloway LibrarySearch
        <span aria-hidden="true"> ↗</span>
      </a>
    </div>
  )
}
