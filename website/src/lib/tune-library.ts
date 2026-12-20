/**
 * The collection of tunes: splitting files into tunes and searching them.
 *
 * @module
 */
import { parseAbcHeader } from "./abc-header";

/** One tune of the collection. */
export type Tune = {
  /** Unique within the collection: the file path and the place in the file. */
  id: string;
  /** Path of the file inside the tunes folder, with forward slashes. */
  fileName: string;
  /** Title from the tune, or the file name if it has none. */
  title: string;
  /** Composer from the tune, empty if it names none. */
  composer: string;
  /** The ABC text of this tune alone. */
  abc: string;
};

/** Starts every tune of a file. */
const TUNE_START = /^X:/m;

/** Where one tune ends and the next begins. */
const TUNE_BOUNDARY = /^(?=X:)/m;

/** The marks that normalizing splits off a letter, e.g. the dots of `ö`. */
const COMBINING_MARKS = /\p{M}/gu;

/** The byte order mark some editors put at the start of a file. */
const BYTE_ORDER_MARK = "\uFEFF";

/**
 * Turns the text of one ABC file into its tunes.
 *
 * @param fileName - path of the file inside the tunes folder
 * @param text - the content of the file, may hold several tunes
 * @returns one entry per tune - none for a file without notes
 */
export function tunesOfFile(fileName: string, text: string): Tune[] {
  return splitTunes(text).map((abc, index) => {
    const header = parseAbcHeader(abc);
    return {
      id: `${fileName}#${index}`,
      fileName,
      title: header.title || fileName,
      composer: header.composer,
      abc,
    };
  });
}

/**
 * Filters the tunes by a search text.
 *
 * @remarks
 * Every word of the query has to occur in the title, the composer or the
 * file name. Case and accents do not matter, so `floete` does not find
 * `Flöte`, but `flote` does.
 *
 * @param tunes - the tunes to search
 * @param query - what the user typed; empty finds everything
 * @returns the matching tunes, in their given order
 */
export function searchTunes(tunes: readonly Tune[], query: string): Tune[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return tunes.filter((tune) => {
    const haystack = normalize(
      `${tune.title} ${tune.composer} ${tune.fileName}`,
    );
    return words.every((word) => haystack.includes(word));
  });
}

/**
 * Orders tunes by title, the way a German index does.
 *
 * @param tunes - the tunes, left untouched
 * @returns a sorted copy
 */
export function sortTunes(tunes: readonly Tune[]): Tune[] {
  return [...tunes].sort(
    (a, b) =>
      a.title.localeCompare(b.title, "de", { numeric: true }) ||
      a.id.localeCompare(b.id),
  );
}

/** The tunes of a file, each starting at its `X:` field. */
function splitTunes(text: string): string[] {
  const clean = text.replace(BYTE_ORDER_MARK, "").trim();
  let tunes: string[];
  if (TUNE_START.test(clean)) {
    tunes = clean
      .split(TUNE_BOUNDARY)
      .filter((part) => TUNE_START.test(part))
      .map((part) => `${part.trim()}\n`);
  } else {
    tunes = clean ? [`${clean}\n`] : [];
  }
  return tunes;
}

/** Lower case and without accents, for comparing. */
function normalize(text: string): string {
  return text.normalize("NFD").replace(COMBINING_MARKS, "").toLowerCase();
}
