/**
 * A score as it is read from a MusicXML file, before it is written as ABC.
 *
 * @module
 */

/** A length as a fraction of a whole note. */
export type Fraction = { num: number; den: number };

/** One pitch of a note or chord. */
export type ScorePitch = {
  /** The letter of the note, "C" to "B". */
  step: string;
  /** How many half steps it is raised - negative if lowered. */
  alter: number;
  /** The octave: 4 starts at middle C. */
  octave: number;
  /** Whether the file shows an accidental in front of it. */
  marked: boolean;
  /** Whether a tie leads on to the next note. */
  tied: boolean;
};

/** A syllable sung to a note. */
export type ScoreSyllable = {
  text: string;
  /** Whether the word goes on with the next syllable. */
  joined: boolean;
};

/** A note, a chord or a rest. */
export type ScoreEvent = {
  rest: boolean;
  /** A rest that only fills time and is not drawn. */
  hidden: boolean;
  /** The pitches: one for a note, several for a chord, none for a rest. */
  pitches: ScorePitch[];
  /** The length as it is written - in a tuplet the one before shrinking. */
  length: Fraction;
  /** The ratio of the tuplet the event belongs to, null outside of one. */
  tuplet: { actual: number; normal: number } | null;
  /** Whether a tuplet ends with the event. */
  tupletEnd: boolean;
  /** The grace notes in front of the event. */
  graces: ScorePitch[];
  /** How many slurs start and end at the event. */
  slurStarts: number;
  slurStops: number;
  /** What stands in front of the event in ABC: dynamics and signs. */
  marks: string[];
  /** The chord symbol above the event, empty without one. */
  chordSymbol: string;
  /** The syllables below the event, by the number of their verse. */
  lyrics: Record<string, ScoreSyllable>;
  /** Whether a beam joins the event to the next one. */
  beamed: boolean;
};

/** One measure of one staff. */
export type ScoreMeasure = {
  /** The key the measure stands in, as sharps (positive) or flats. */
  fifths: number;
  /** Changes of key, meter or clef in front of it, as ABC fields. */
  fields: string[];
  /** Whether a repeat starts with the measure. */
  repeatStart: boolean;
  /** The number of the ending that starts with it, empty without one. */
  ending: string;
  /** The bar line at its end, as ABC writes it. */
  closing: string;
  /** Whether a new line of the sheet starts with it. */
  newLine: boolean;
  /** The voices that sound at the same time on the staff. */
  layers: ScoreEvent[][];
};

/** One staff of the score - a voice in ABC. */
export type ScoreVoice = {
  name: string;
  shortName: string;
  /** The clef as ABC names it. */
  clef: string;
  /** How many staves its instrument has - the first of them counts them. */
  staves: number;
  measures: ScoreMeasure[];
};

/** A whole score. */
export type Score = {
  title: string;
  composer: string;
  /** The meter as ABC writes it, e.g. "3/4" or "C". */
  meter: string;
  /** The key as ABC writes it, e.g. "Bb" or "Am". */
  key: string;
  /** The tempo in quarter notes a minute, 0 if the file gives none. */
  tempo: number;
  voices: ScoreVoice[];
};

/**
 * Shortens a fraction.
 *
 * @param num - the numerator
 * @param den - the denominator, not 0
 * @returns the same value with the smallest whole numbers
 */
export function fraction(num: number, den: number): Fraction {
  let high = Math.abs(Math.round(num));
  let low = Math.abs(Math.round(den));
  while (low > 0) {
    [high, low] = [low, high % low];
  }
  const divisor = high || 1;
  return { num: Math.round(num) / divisor, den: Math.round(den) / divisor };
}
