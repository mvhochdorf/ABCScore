/**
 * Rewriting an ABC tune for the voices the user wants to see and hear:
 * hidden voices are cut out, the others get their instrument.
 *
 * @module
 */
import type { AbcVoice } from "./abc-header";

/** What the user chose for one voice. */
export type VoiceChoice = {
  /** Not drawn and not played. */
  hidden: boolean;
  /** Drawn, but silent. */
  muted: boolean;
  /** General MIDI program number of the instrument. */
  program: number;
};

/** One voice of a tune with the choices that apply to it. */
export type VoiceState = VoiceChoice & {
  /** The id the tune uses for the voice. */
  id: string;
  /** What the choices are remembered under - shared by all tunes. */
  key: string;
  /** The name to show. */
  label: string;
  /** A drum part: it keeps its drums whatever instrument is chosen. */
  percussion?: boolean;
};

/** A stretch of the drawn text that was taken over from the tune as it is. */
export type CopiedStretch = {
  /** Where it starts in the drawn text. */
  drawn: number;
  /** Where it starts in the tune. */
  source: number;
  length: number;
};

/** The text that is drawn for a tune, and how to get back to the tune. */
export type DrawnTune = {
  abc: string;
  stretches: CopiedStretch[];
};

/** A line of the tune with the place it starts at. */
type SourceLine = {
  text: string;
  source: number;
};

/** A piece of a drawn line: copied from a place in the tune, or added. */
type Part = {
  text: string;
  source: number | null;
};

/** The choices for a voice nobody has touched yet. */
export const DEFAULT_VOICE_CHOICE: VoiceChoice = {
  hidden: false,
  muted: false,
  program: 0,
};

/** Puts a voice on the channel General MIDI keeps for the drums. */
const DRUM_CHANNEL = "MIDI channel 10";

/** Ends the header of a tune. */
const KEY_FIELD = /^K:/;

/** A voice field on a line of its own. */
const VOICE_LINE = /^V:\s*([^\s\]]+)/;

/** A voice field at the start of a line of music. */
const INLINE_VOICE = /^\[V:\s*([^\s\]]+)[^\]]*\]/;

/** The directives that arrange the voices into a score. */
const SCORE_DIRECTIVE = /^%%(score|staves)\b/;

/** Brackets of a score directive that hold no voice any more. */
const EMPTY_GROUP = /[[({]\s*[\])}]/g;

/**
 * Combines the voices of a tune with what the user chose for them.
 *
 * @remarks
 * Choices are remembered by voice name, so "2. Stimme" stays hidden in every
 * tune that has one. If that would hide every voice of a tune, all are shown.
 *
 * @param voices - the voices from the header of the tune
 * @param choices - the remembered choices, by voice key
 * @param defaultProgram - instrument of the voices without a choice
 * @returns one state per voice, in the order of the tune
 */
export function resolveVoices(
  voices: readonly AbcVoice[],
  choices: Readonly<Record<string, VoiceChoice | undefined>>,
  defaultProgram: number = DEFAULT_VOICE_CHOICE.program,
): VoiceState[] {
  const states = voices.map((voice, index) => {
    const key = voice.name || voice.id;
    return {
      ...(choices[key] ?? { ...DEFAULT_VOICE_CHOICE, program: defaultProgram }),
      id: voice.id,
      key,
      label: voice.name || `Stimme ${index + 1}`,
      percussion: voice.percussion,
    };
  });
  const allHidden = states.every((state) => state.hidden);
  return allHidden
    ? states.map((state) => ({ ...state, hidden: false }))
    : states;
}

/**
 * The muted voices the way the synthesizer counts them.
 *
 * @param voices - all voices of the tune
 * @returns indexes among the voices that are not hidden
 */
export function mutedIndexes(voices: readonly VoiceState[]): number[] {
  return voices
    .filter((voice) => !voice.hidden)
    .flatMap((voice, index) => (voice.muted ? [index] : []));
}

/**
 * Cuts the hidden voices out of a tune and sets the instruments of the rest.
 *
 * @param abc - the ABC text of one tune
 * @param voices - the voices of that tune with their choices
 * @returns the ABC text to draw and play
 */
export function applyVoiceChoices(
  abc: string,
  voices: readonly VoiceState[],
): string {
  return drawVoiceChoices(abc, voices).abc;
}

/**
 * Like {@link applyVoiceChoices}, and remembers where the text came from.
 *
 * @param abc - the ABC text of one tune
 * @param voices - the voices of that tune with their choices
 * @returns the ABC text to draw and play, with its way back to the tune
 */
export function drawVoiceChoices(
  abc: string,
  voices: readonly VoiceState[],
): DrawnTune {
  const byId = new Map(voices.map((voice) => [voice.id, voice]));
  const hiddenIds = voices.filter((v) => v.hidden).map((v) => v.id);
  const lines = sourceLines(abc);
  const headerEnd = lines.findIndex((line) => KEY_FIELD.test(line.text)) + 1;
  const out: Part[][] = [];

  for (const line of lines.slice(0, headerEnd)) {
    const voice = VOICE_LINE.exec(line.text);
    if (SCORE_DIRECTIVE.test(line.text)) {
      const kept = withoutVoices(line.text, hiddenIds);
      out.push(kept === line.text ? [line] : [added(kept)]);
    } else if (!voice || !byId.get(voice[1])?.hidden) {
      out.push([line]);
    }
  }

  const announced = new Set<string>();
  let current = voices[0]?.id ?? "";
  for (const line of lines.slice(headerEnd)) {
    const voiceLine = VOICE_LINE.exec(line.text);
    const inline = INLINE_VOICE.exec(line.text);
    current = voiceLine?.[1] ?? inline?.[1] ?? current;
    const state = byId.get(current);
    if (!state?.hidden) {
      const first = state !== undefined && !announced.has(current);
      // A drum part gets the drum channel: its notes are drums, not pitches.
      const program = state?.percussion
        ? DRUM_CHANNEL
        : `MIDI program ${state?.program ?? 0}`;
      if (inline && first) {
        const split = inline[0].length;
        out.push([
          { text: line.text.slice(0, split), source: line.source },
          added(`[I:${program}]`),
          { text: line.text.slice(split), source: line.source + split },
        ]);
      } else if (voiceLine && first) {
        out.push([line], [added(`%%${program}`)]);
      } else if (first && line.text.trim() !== "") {
        out.push([added(`%%${program}`)], [line]);
      } else {
        out.push([line]);
      }
      if (first && line.text.trim() !== "") {
        announced.add(current);
      }
    }
  }
  return joined(out);
}

/**
 * Where a place of the drawn text stands in the tune it was made from.
 *
 * @param tune - the drawn text with its way back
 * @param position - a character position in the drawn text
 * @returns the position in the tune - null for text that was added
 */
export function toSource(tune: DrawnTune, position: number): number | null {
  const stretch = tune.stretches.find(
    (copied) =>
      copied.drawn <= position && position <= copied.drawn + copied.length,
  );
  return stretch ? stretch.source + position - stretch.drawn : null;
}

/**
 * Where a place of the tune stands in the text drawn from it.
 *
 * @param tune - the drawn text with its way back
 * @param position - a character position in the tune
 * @returns the position in the drawn text - null inside a hidden voice
 */
export function toDrawn(tune: DrawnTune, position: number): number | null {
  const stretch = tune.stretches.find(
    (copied) =>
      copied.source <= position && position <= copied.source + copied.length,
  );
  return stretch ? stretch.drawn + position - stretch.source : null;
}

/** The lines of a tune with the place each starts at. */
function sourceLines(abc: string): SourceLine[] {
  const lines: SourceLine[] = [];
  let start = 0;
  for (const text of abc.split("\n")) {
    lines.push({ text: text.replace(/\r$/, ""), source: start });
    start += text.length + 1;
  }
  return lines;
}

/** A piece of text the tune does not have. */
function added(text: string): Part {
  return { text, source: null };
}

/** Puts the lines together and notes where the copied pieces ended up. */
function joined(lines: readonly Part[][]): DrawnTune {
  const stretches: CopiedStretch[] = [];
  let abc = "";
  lines.forEach((parts, index) => {
    abc += index > 0 ? "\n" : "";
    for (const part of parts) {
      if (part.source !== null) {
        stretches.push({
          drawn: abc.length,
          source: part.source,
          length: part.text.length,
        });
      }
      abc += part.text;
    }
  });
  return { abc, stretches };
}

/** A score directive without the given voice ids. */
function withoutVoices(line: string, ids: readonly string[]): string {
  const [directive, ...tokens] = line.split(/\s+/);
  const kept = tokens
    .map((token) => {
      const id = token.replace(/[[\](){}|]/g, "");
      return ids.includes(id) ? token.replace(id, "") : token;
    })
    .filter(Boolean);
  let groups = kept.join(" ");
  let previous = "";
  while (groups !== previous) {
    previous = groups;
    groups = groups.replace(EMPTY_GROUP, "").trim();
  }
  return groups ? `${directive} ${groups}` : "%";
}
