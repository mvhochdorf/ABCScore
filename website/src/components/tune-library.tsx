/**
 * The list of all tunes with its search field.
 *
 * @module
 */
import type { ReactElement } from "react";
import { useState } from "react";
import type { Tune } from "@/lib/tune-library";
import { searchTunes } from "@/lib/tune-library";

type TuneLibraryProps = {
  tunes: Tune[];
  /** Id of the tune shown right now, null if it is not from the list. */
  selectedId: string | null;
  onSelect: (tune: Tune) => void;
};

/** Search field and the tunes it finds; a click opens a tune. */
export function TuneLibrary({
  tunes,
  selectedId,
  onSelect,
}: TuneLibraryProps): ReactElement {
  const [query, setQuery] = useState("");
  const found = searchTunes(tunes, query);

  return (
    <nav
      aria-label="Stücke"
      className="border-line bg-paper flex max-h-72 flex-col rounded-xl border shadow-sm lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)]"
    >
      <div className="border-line border-b p-3">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Stück oder Komponist suchen"
          aria-label="Stücke durchsuchen"
          className="border-line focus:border-accent w-full bg-paper rounded-md border px-3 py-2 text-sm outline-none"
        />
        <p className="text-ink-soft mt-2 text-xs" aria-live="polite">
          {query.trim()
            ? `${found.length} von ${tunes.length} Stücken`
            : `${tunes.length} Stücke`}
        </p>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto p-1">
        {found.map((tune) => (
          <li key={tune.id}>
            <button
              type="button"
              onClick={() => onSelect(tune)}
              aria-current={tune.id === selectedId ? "true" : undefined}
              className="hover:bg-desk aria-[current]:bg-accent/10 w-full rounded-md px-3 py-2 text-left"
            >
              <span className="block truncate text-sm font-medium">
                {tune.title}
              </span>
              {tune.composer ? (
                <span className="text-ink-soft block truncate text-xs">
                  {tune.composer}
                </span>
              ) : null}
            </button>
          </li>
        ))}
        {found.length === 0 ? (
          <li className="text-ink-soft px-3 py-4 text-sm">
            {tunes.length === 0
              ? "Noch keine Stücke - .abc-Dateien in den Ordner tunes legen."
              : "Kein Stück gefunden."}
          </li>
        ) : null}
      </ul>
    </nav>
  );
}
