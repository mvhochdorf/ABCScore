/**
 * The player screen: the tune collection, the open tune, and the button to
 * open a file from the user's own device.
 *
 * @module
 */
"use client";

import Link from "next/link";
import type { ChangeEvent, ReactElement } from "react";
import { useRef, useState } from "react";
import { FolderIcon } from "@/components/icons";
import { ThemeToggle } from "@/components/theme-toggle";
import { TuneLibrary } from "@/components/tune-library";
import { TuneView } from "@/components/tune-view";
import type { Tune } from "@/lib/tune-library";

/** The tune on screen. */
type OpenTune = {
  /** Changes with every opened tune, so each gets a fresh view. */
  key: string;
  /** Id in the collection, null for a file from the user's device. */
  libraryId: string | null;
  fileName: string;
  /** What the tempo of the tune is remembered under. */
  storageKey: string;
  abc: string;
};

type ScorePlayerProps = {
  /** All tunes of the collection, in the order to list them. */
  tunes: Tune[];
};

/** The whole player: header, tune list with search, and the open tune. */
export function ScorePlayer({ tunes }: ScorePlayerProps): ReactElement {
  const [open, setOpen] = useState<OpenTune | null>(
    tunes.length > 0 ? fromLibrary(tunes[0]) : null,
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const openedFiles = useRef(0);

  function openFile(event: ChangeEvent<HTMLInputElement>): void {
    const picked = event.target.files?.[0];
    if (picked) {
      void picked.text().then((abc) => {
        openedFiles.current++;
        setOpen({
          key: `file#${openedFiles.current}`,
          libraryId: null,
          fileName: picked.name,
          storageKey: `file:${picked.name}`,
          abc,
        });
      });
    }
    // Lets the same file be picked again, e.g. after it was changed on disk.
    event.target.value = "";
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-7xl flex-col px-4 sm:px-6">
      <header className="flex items-center gap-4 py-4">
        <h1 className="text-lg font-semibold tracking-tight">ABCScore</h1>
        <p className="text-ink-soft min-w-0 flex-1 truncate text-sm">
          {open?.fileName}
        </p>
        <Link href="/wbs/" className="text-accent text-sm hover:underline">
          Bläser-Simulator
        </Link>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="border-line bg-paper hover:border-ink-soft flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-colors"
        >
          <FolderIcon />
          Datei öffnen
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".abc,.txt,text/plain"
          onChange={openFile}
          className="hidden"
        />
        <ThemeToggle />
      </header>
      <div className="flex flex-1 flex-col gap-4 lg:grid lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-start lg:gap-6">
        <TuneLibrary
          tunes={tunes}
          selectedId={open?.libraryId ?? null}
          onSelect={(tune) => setOpen(fromLibrary(tune))}
        />
        {open ? (
          <TuneView
            key={open.key}
            abc={open.abc}
            storageKey={open.storageKey}
          />
        ) : (
          <p className="text-ink-soft py-8 text-center">
            Noch kein Stück geöffnet.
          </p>
        )}
      </div>
    </div>
  );
}

function fromLibrary(tune: Tune): OpenTune {
  return {
    key: tune.id,
    libraryId: tune.id,
    fileName: tune.fileName,
    storageKey: tune.id,
    abc: tune.abc,
  };
}
