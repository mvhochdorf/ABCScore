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
  const byId = new Map(voices.map((voice) => [voice.id, voice]));
  const hiddenIds = voices.filter((v) => v.hidden).map((v) => v.id);
  const lines = abc.split(/\r?\n/);
  const headerEnd = lines.findIndex((line) => KEY_FIELD.test(line)) + 1;
  const out: string[] = [];

  for (const line of lines.slice(0, headerEnd)) {
    const voice = VOICE_LINE.exec(line);
    if (SCORE_DIRECTIVE.test(line)) {
      out.push(withoutVoices(line, hiddenIds));
    } else if (!voice || !byId.get(voice[1])?.hidden) {
      out.push(line);
    }
  }

  const announced = new Set<string>();
  let current = voices[0]?.id ?? "";
  for (const line of lines.slice(headerEnd)) {
    const voiceLine = VOICE_LINE.exec(line);
    const inline = INLINE_VOICE.exec(line);
    current = voiceLine?.[1] ?? inline?.[1] ?? current;
    const state = byId.get(current);
    if (!state?.hidden) {
      const first = state !== undefined && !announced.has(current);
      // A drum part gets the drum channel: its notes are drums, not pitches.
      const program = state?.percussion
        ? DRUM_CHANNEL
        : `MIDI program ${state?.program ?? 0}`;
      if (inline && first) {
        const rest = line.slice(inline[0].length);
        out.push(`${inline[0]}[I:${program}]${rest}`);
      } else if (voiceLine && first) {
        out.push(line, `%%${program}`);
      } else if (first && line.trim() !== "") {
        out.push(`%%${program}`, line);
      } else {
        out.push(line);
      }
      if (first && line.trim() !== "") {
        announced.add(current);
      }
    }
  }
  return out.join("\n");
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
