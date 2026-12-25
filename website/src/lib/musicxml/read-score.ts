/**
 * Reading a score out of a MusicXML file: its parts become staves with
 * measures of notes, chords and rests.
 *
 * @module
 */
import { fraction } from "./score";
import type {
  Score,
  ScoreEvent,
  ScoreMeasure,
  ScorePitch,
  ScoreVoice,
} from "./score";
import { child, childrenOf, numberOf, textOf } from "./xml";
import type { XmlNode } from "./xml";

/** What is known while a part is read from its first measure to its last. */
type PartState = {
  /** How many steps of time the file counts in a quarter note. */
  divisions: number;
  /** How many staves the part is written on. */
  staves: number;
  /** The key right now: sharps (positive) or flats, and its ABC name. */
  fifths: number;
  key: string;
  /** The meter right now, as ABC writes it. */
  meter: string;
  /** The key and meter of the first measure. */
  firstKey: string;
  firstMeter: string;
  /** The tempo in quarter notes a minute, 0 as long as none was given. */
  tempo: number;
  /** The clef every staff starts with, by the number of the staff. */
  clefs: Map<number, string>;
  /** The kind of hairpin that is open, empty for none. */
  wedge: string;
};

/** What is known while one measure is read. */
type MeasureState = {
  /** The place in the measure, in steps of time. */
  cursor: number;
  /** Where the last note started - a chord adds its notes there. */
  chordStart: number;
  /** Where every layer has got to, by staff and layer. */
  reached: Map<string, number>;
  /** The events of every layer, by staff and then by layer. */
  layers: Map<number, Map<string, ScoreEvent[]>>;
  /** What waits for the next note of a staff: dynamics and signs. */
  marks: Map<number, string[]>;
  /** The grace notes that wait for the next note of a layer. */
  graces: Map<string, ScorePitch[]>;
  /** The chord symbol that waits for the next note. */
  chordSymbol: string;
  /** The fields in front of the measure, by staff - 0 is for every staff. */
  fields: Map<number, string[]>;
  repeatStart: boolean;
  ending: string;
  closing: string;
  newLine: boolean;
};

/** The staff and the layer of notes that name neither. */
const FIRST_STAFF = 1;
const FIRST_LAYER = "1";

/** Where fields are kept that go in front of every staff of a part. */
const EVERY_STAFF = 0;

/** How many quarter notes make a whole note. */
const QUARTERS = 4;

/** The plain bar line, the double one, the final one and the repeat. */
const BAR = "|";
const BAR_STYLES: Readonly<Record<string, string>> = {
  "light-light": "||",
  "light-heavy": "|]",
  "heavy-heavy": "|]",
};
const REPEAT_END = ":|";

/** The major keys from seven flats to seven sharps. */
const MAJOR_KEYS = [..."Cb Gb Db Ab Eb Bb F C G D A E B F# C#".split(" ")];

/** The minor keys from seven flats to seven sharps. */
const MINOR_KEYS = [
  ..."Abm Ebm Bbm Fm Cm Gm Dm Am Em Bm F#m C#m G#m D#m A#m".split(" "),
];

/** The most flats or sharps a key has. */
const MOST_ACCIDENTALS = 7;

/** The meters written as a sign. */
const METER_SIGNS: Readonly<Record<string, string>> = {
  common: "C",
  cut: "C|",
};

/** The clefs by their sign, as ABC names them. */
const CLEFS: Readonly<Record<string, string>> = {
  G: "treble",
  F: "bass",
  C: "alto",
  percussion: "perc",
};

/** The line the C clef of the tenor stands on. */
const TENOR_LINE = 4;

/** The dynamics ABC knows. */
const DYNAMICS = [
  "pppp",
  "ppp",
  "pp",
  "p",
  "mp",
  "mf",
  "f",
  "ff",
  "fff",
  "ffff",
  "sfz",
  "fp",
];

/** The signs at a note, as ABC writes them. */
const SIGNS: Readonly<Record<string, string>> = {
  staccato: ".",
  accent: "!>!",
  tenuto: "!tenuto!",
  fermata: "!fermata!",
  "trill-mark": "!trill!",
};

/** The groups of signs inside the notations of a note. */
const SIGN_GROUPS = ["articulations", "ornaments"];

/** How a hairpin starts and ends, by its kind. */
const WEDGES: Readonly<Record<string, { start: string; end: string }>> = {
  crescendo: { start: "!<(!", end: "!<)!" },
  diminuendo: { start: "!>(!", end: "!>)!" },
};

/** The note values a tempo is given in, in quarter notes. */
const BEAT_UNITS: Readonly<Record<string, number>> = {
  whole: 4,
  half: 2,
  quarter: 1,
  eighth: 0.5,
  "16th": 0.25,
};

/** What a dot adds to a note value. */
const DOTTED = 1.5;

/** The kinds of chord symbols, as they are written behind the root. */
const CHORD_KINDS: Readonly<Record<string, string>> = {
  major: "",
  minor: "m",
  augmented: "aug",
  diminished: "dim",
  dominant: "7",
  "major-seventh": "maj7",
  "minor-seventh": "m7",
  "diminished-seventh": "dim7",
  "half-diminished": "m7b5",
  "major-sixth": "6",
  "minor-sixth": "m6",
  "dominant-ninth": "9",
  "suspended-second": "sus2",
  "suspended-fourth": "sus4",
};

/** The signs of a raised and a lowered root of a chord symbol. */
const SHARP = "#";
const FLAT = "b";

/** The parts of a word that go on in the next syllable. */
const JOINED_SYLLABLES = ["begin", "middle"];

/** The states of a beam that lead on to the next note. */
const BEAM_GOES_ON = ["begin", "continue"];

/**
 * Reads the score of a MusicXML file.
 *
 * @param root - the outermost element, a `score-partwise`
 * @returns the score - key, meter and tempo are those of its first part
 */
export function readScore(root: XmlNode): Score {
  const names = new Map(
    childrenOf(child(root, "part-list"), "score-part").map((part) => [
      part.attributes.id,
      part,
    ]),
  );
  const parts = childrenOf(root, "part").map((part) =>
    readPart(part, names.get(part.attributes.id)),
  );
  const [first] = parts;
  for (const part of parts) {
    // A transposing instrument is written in a key of its own.
    if (first && part.state.firstKey !== first.state.firstKey) {
      for (const voice of part.voices) {
        voice.measures[0]?.fields.unshift(`[K:${part.state.firstKey}]`);
      }
    }
  }
  const creators = childrenOf(child(root, "identification"), "creator");
  return {
    title:
      textOf(child(root, "work"), "work-title") ||
      textOf(root, "movement-title"),
    composer:
      creators
        .find((creator) => creator.attributes.type === "composer")
        ?.text.trim() ?? "",
    meter: first?.state.firstMeter ?? "",
    key: first?.state.firstKey ?? "C",
    tempo: parts.find((part) => part.state.tempo > 0)?.state.tempo ?? 0,
    voices: parts.flatMap((part) => part.voices),
  };
}

/**
 * Reads one part with all its staves.
 *
 * @param part - the part of the file
 * @param info - what the list of parts says about it, if anything
 * @returns its staves and what was known at its end
 */
function readPart(
  part: XmlNode,
  info: XmlNode | undefined,
): { voices: ScoreVoice[]; state: PartState } {
  const state: PartState = {
    divisions: 1,
    staves: 1,
    fifths: 0,
    key: "C",
    meter: "",
    firstKey: "C",
    firstMeter: "",
    tempo: 0,
    clefs: new Map(),
    wedge: "",
  };
  const rows = childrenOf(part, "measure").map((measure, index) =>
    readMeasure(measure, state, index === 0),
  );
  const voices = Array.from({ length: state.staves }, (_staff, index) => ({
    // Only the first staff of an instrument carries its name.
    name: index === 0 ? textOf(info, "part-name") : "",
    shortName: index === 0 ? textOf(info, "part-abbreviation") : "",
    clef: state.clefs.get(index + 1) ?? CLEFS.G,
    staves: index === 0 ? state.staves : 0,
    measures: rows.map((row) => row.get(index + 1) ?? emptyMeasure(0)),
  }));
  return { voices, state };
}

/**
 * Reads one measure of a part.
 *
 * @param measure - the measure of the file
 * @param state - what is known of the part, changed here
 * @param first - whether it is the first measure of the part
 * @returns the measure of every staff, by the number of the staff
 */
function readMeasure(
  measure: XmlNode,
  state: PartState,
  first: boolean,
): Map<number, ScoreMeasure> {
  const now: MeasureState = {
    cursor: 0,
    chordStart: 0,
    reached: new Map(),
    layers: new Map(),
    marks: new Map(),
    graces: new Map(),
    chordSymbol: "",
    fields: new Map(),
    repeatStart: false,
    ending: "",
    closing: BAR,
    newLine: false,
  };
  for (const element of measure.children) {
    switch (element.name) {
      case "attributes":
        readAttributes(element, state, now, first);
        break;
      case "note":
        readNote(element, state, now);
        break;
      case "backup":
        now.cursor -= numberOf(element, "duration", 0);
        break;
      case "forward":
        now.cursor += numberOf(element, "duration", 0);
        break;
      case "direction":
        readDirection(element, state, now);
        break;
      case "harmony":
        now.chordSymbol = chordSymbolOf(element);
        break;
      case "barline":
        readBarline(element, now);
        break;
      case "sound":
        state.tempo ||= Number(element.attributes.tempo) || 0;
        break;
      case "print":
        now.newLine =
          element.attributes["new-system"] === "yes" ||
          element.attributes["new-page"] === "yes";
        break;
      default:
        break;
    }
  }
  const row = new Map<number, ScoreMeasure>();
  for (let staff = FIRST_STAFF; staff <= state.staves; staff++) {
    row.set(staff, {
      fifths: state.fifths,
      fields: [
        ...(now.fields.get(EVERY_STAFF) ?? []),
        ...(now.fields.get(staff) ?? []),
      ],
      repeatStart: now.repeatStart,
      ending: now.ending,
      closing: now.closing,
      newLine: now.newLine,
      layers: [...(now.layers.get(staff)?.values() ?? [])],
    });
  }
  return row;
}

/**
 * Reads the attributes of a measure: steps of time, key, meter, clefs.
 *
 * @param attributes - the element of the file
 * @param state - what is known of the part, changed here
 * @param now - what is known of the measure, changed here
 * @param first - whether it is the first measure of the part
 */
function readAttributes(
  attributes: XmlNode,
  state: PartState,
  now: MeasureState,
  first: boolean,
): void {
  const key = child(attributes, "key");
  const time = child(attributes, "time");
  state.divisions = numberOf(attributes, "divisions", state.divisions);
  state.staves = numberOf(attributes, "staves", state.staves);
  if (key) {
    state.fifths = numberOf(key, "fifths", 0);
    state.key = keyName(state.fifths, textOf(key, "mode"));
  }
  if (time) {
    state.meter = meterOf(time);
  }
  if (first) {
    state.firstKey = state.key;
    state.firstMeter = state.meter;
  } else {
    const fields = now.fields.get(EVERY_STAFF) ?? [];
    now.fields.set(EVERY_STAFF, [
      ...fields,
      ...(key ? [`[K:${state.key}]`] : []),
      ...(time ? [`[M:${state.meter}]`] : []),
    ]);
  }
  for (const clef of childrenOf(attributes, "clef")) {
    const staff = Number(clef.attributes.number) || FIRST_STAFF;
    const name = clefName(clef);
    if (first && !state.clefs.has(staff)) {
      state.clefs.set(staff, name);
    } else {
      now.fields.set(staff, [
        ...(now.fields.get(staff) ?? []),
        `[K:${state.key} clef=${name}]`,
      ]);
    }
  }
}

/**
 * Reads a note, a rest or one more note of a chord.
 *
 * @param note - the note of the file
 * @param state - what is known of the part
 * @param now - what is known of the measure, changed here
 */
function readNote(note: XmlNode, state: PartState, now: MeasureState): void {
  const staff = numberOf(note, "staff", FIRST_STAFF);
  const layerName = textOf(note, "voice") || FIRST_LAYER;
  const place = `${staff}:${layerName}`;
  const duration = numberOf(note, "duration", 0);
  const inChord = child(note, "chord") !== undefined;
  const rest = child(note, "rest") !== undefined;
  const pitch = pitchOf(note);
  const layer = layerOf(now, staff, layerName);
  if (child(note, "cue")) {
    // Cue notes are not played: their time is left empty.
    now.cursor += inChord ? 0 : duration;
  } else if (child(note, "grace")) {
    if (pitch) {
      now.graces.set(place, [...(now.graces.get(place) ?? []), pitch]);
    }
  } else if (inChord) {
    if (pitch) {
      layer[layer.length - 1]?.pitches.push(pitch);
    }
  } else {
    const whole = QUARTERS * state.divisions;
    const gap = now.cursor - (now.reached.get(place) ?? 0);
    const tuplet = tupletOf(note);
    if (gap > 0) {
      layer.push({
        ...emptyEvent(),
        hidden: true,
        length: fraction(gap, whole),
      });
    }
    layer.push({
      ...emptyEvent(),
      ...signsOf(note),
      rest: rest || !pitch,
      hidden: rest && note.attributes["print-object"] === "no",
      pitches: pitch && !rest ? [pitch] : [],
      length: fraction(
        duration * (tuplet?.actual ?? 1),
        whole * (tuplet?.normal ?? 1),
      ),
      tuplet,
      graces: now.graces.get(place) ?? [],
      chordSymbol: now.chordSymbol,
      lyrics: lyricsOf(note),
      beamed: childrenOf(note, "beam").some(
        (beam) =>
          (beam.attributes.number ?? "1") === "1" &&
          BEAM_GOES_ON.includes(beam.text.trim()),
      ),
    });
    layer[layer.length - 1].marks.unshift(...(now.marks.get(staff) ?? []));
    now.marks.delete(staff);
    now.graces.delete(place);
    now.chordSymbol = "";
    now.chordStart = now.cursor;
    now.cursor += duration;
    now.reached.set(place, now.cursor);
  }
}

/**
 * Reads a direction: dynamics, hairpins and the tempo.
 *
 * @param direction - the direction of the file
 * @param state - what is known of the part, changed here
 * @param now - what is known of the measure, changed here
 */
function readDirection(
  direction: XmlNode,
  state: PartState,
  now: MeasureState,
): void {
  const staff = numberOf(direction, "staff", FIRST_STAFF);
  const marks = now.marks.get(staff) ?? [];
  for (const type of childrenOf(direction, "direction-type")) {
    const wedge = child(type, "wedge")?.attributes.type ?? "";
    const metronome = child(type, "metronome");
    for (const dynamic of child(type, "dynamics")?.children ?? []) {
      if (DYNAMICS.includes(dynamic.name)) {
        marks.push(`!${dynamic.name}!`);
      }
    }
    if (WEDGES[wedge]) {
      marks.push(WEDGES[wedge].start);
      state.wedge = wedge;
    } else if (wedge === "stop" && WEDGES[state.wedge]) {
      marks.push(WEDGES[state.wedge].end);
      state.wedge = "";
    }
    if (metronome && state.tempo === 0) {
      const unit = BEAT_UNITS[textOf(metronome, "beat-unit")] ?? 1;
      const dot = child(metronome, "beat-unit-dot") ? DOTTED : 1;
      state.tempo = Math.round(
        numberOf(metronome, "per-minute", 0) * unit * dot,
      );
    }
  }
  state.tempo ||= Number(child(direction, "sound")?.attributes.tempo) || 0;
  now.marks.set(staff, marks);
}

/**
 * Reads a bar line: its look, repeats and endings.
 *
 * @param barline - the bar line of the file
 * @param now - what is known of the measure, changed here
 */
function readBarline(barline: XmlNode, now: MeasureState): void {
  const repeat = child(barline, "repeat")?.attributes.direction ?? "";
  const ending = child(barline, "ending");
  if (barline.attributes.location === "left") {
    now.repeatStart = repeat === "forward";
  } else {
    now.closing = BAR_STYLES[textOf(barline, "bar-style")] ?? now.closing;
    now.closing = repeat === "backward" ? REPEAT_END : now.closing;
  }
  if (repeat === "forward") {
    now.repeatStart = true;
  }
  if (ending?.attributes.type === "start") {
    now.ending = ending.attributes.number ?? "";
  }
}

/**
 * Finds the events of a layer of a staff, making the layer if it is new.
 *
 * @param now - what is known of the measure, changed here
 * @param staff - the number of the staff
 * @param layerName - the name of the layer
 * @returns the events of the layer
 */
function layerOf(
  now: MeasureState,
  staff: number,
  layerName: string,
): ScoreEvent[] {
  const layers = now.layers.get(staff) ?? new Map<string, ScoreEvent[]>();
  const layer = layers.get(layerName) ?? [];
  now.layers.set(staff, layers);
  layers.set(layerName, layer);
  return layer;
}

/**
 * Reads the pitch of a note.
 *
 * @param note - the note of the file
 * @returns the pitch - for a drum the place it is drawn at; null for a rest
 */
function pitchOf(note: XmlNode): ScorePitch | null {
  const pitch = child(note, "pitch");
  const drum = child(note, "unpitched");
  const step = textOf(pitch, "step") || textOf(drum, "display-step");
  return step
    ? {
        step,
        alter: numberOf(pitch, "alter", 0),
        octave: pitch
          ? numberOf(pitch, "octave", QUARTERS)
          : numberOf(drum, "display-octave", QUARTERS),
        marked: child(note, "accidental") !== undefined,
        tied: childrenOf(note, "tie").some(
          (tie) => tie.attributes.type === "start",
        ),
      }
    : null;
}

/**
 * Reads the tuplet a note belongs to.
 *
 * @param note - the note of the file
 * @returns how many notes sound in the time of how many, null outside
 */
function tupletOf(note: XmlNode): { actual: number; normal: number } | null {
  const change = child(note, "time-modification");
  return change
    ? {
        actual: numberOf(change, "actual-notes", 1),
        normal: numberOf(change, "normal-notes", 1),
      }
    : null;
}

/**
 * Reads what the notations of a note say: slurs, signs, the end of a tuplet.
 *
 * @param note - the note of the file
 * @returns the part of an event they fill
 */
function signsOf(
  note: XmlNode,
): Pick<ScoreEvent, "slurStarts" | "slurStops" | "marks" | "tupletEnd"> {
  const notations = childrenOf(note, "notations");
  const slurs = notations.flatMap((group) => childrenOf(group, "slur"));
  const signs = notations.flatMap((group) => [
    ...group.children,
    ...SIGN_GROUPS.flatMap((name) => child(group, name)?.children ?? []),
  ]);
  return {
    slurStarts: slurs.filter((slur) => slur.attributes.type === "start").length,
    slurStops: slurs.filter((slur) => slur.attributes.type === "stop").length,
    marks: signs.flatMap((sign) =>
      SIGNS[sign.name] ? [SIGNS[sign.name]] : [],
    ),
    tupletEnd: notations.some((group) =>
      childrenOf(group, "tuplet").some(
        (tuplet) => tuplet.attributes.type === "stop",
      ),
    ),
  };
}

/**
 * Reads the syllables below a note.
 *
 * @param note - the note of the file
 * @returns the syllables by the number of their verse
 */
function lyricsOf(note: XmlNode): ScoreEvent["lyrics"] {
  const lyrics: ScoreEvent["lyrics"] = {};
  for (const lyric of childrenOf(note, "lyric")) {
    const text = childrenOf(lyric, "text")
      .map((part) => part.text)
      .join("")
      .trim();
    if (text) {
      lyrics[lyric.attributes.number ?? "1"] = {
        text,
        joined: JOINED_SYLLABLES.includes(textOf(lyric, "syllabic")),
      };
    }
  }
  return lyrics;
}

/**
 * Reads a chord symbol.
 *
 * @param harmony - the chord symbol of the file
 * @returns the symbol as it is written, e.g. "Bbm7" - empty without a root
 */
function chordSymbolOf(harmony: XmlNode): string {
  const root = child(harmony, "root");
  const alter = numberOf(root, "root-alter", 0);
  const kind = child(harmony, "kind");
  const sign = alter > 0 ? SHARP : FLAT;
  const step = textOf(root, "root-step");
  return step
    ? step +
        (alter === 0 ? "" : sign) +
        (CHORD_KINDS[kind?.text.trim() ?? ""] ?? kind?.attributes.text ?? "")
    : "";
}

/**
 * Names a key.
 *
 * @param fifths - its sharps (positive) or flats (negative)
 * @param mode - "minor" for a minor key, anything else counts as major
 * @returns the key as ABC writes it, e.g. "Bb" or "F#m"
 */
function keyName(fifths: number, mode: string): string {
  const keys = mode === "minor" ? MINOR_KEYS : MAJOR_KEYS;
  const index = Math.max(
    0,
    Math.min(keys.length - 1, fifths + MOST_ACCIDENTALS),
  );
  return keys[index];
}

/**
 * Reads a meter.
 *
 * @param time - the meter of the file
 * @returns the meter as ABC writes it: "3/4", "C", "C|" or "none"
 */
function meterOf(time: XmlNode): string {
  const beats = childrenOf(time, "beats").map((part) => part.text.trim());
  const types = childrenOf(time, "beat-type").map((part) => part.text.trim());
  const sign = METER_SIGNS[time.attributes.symbol ?? ""];
  const plain = beats.length > 0 ? `${beats.join("+")}/${types[0]}` : "none";
  return child(time, "senza-misura") ? "none" : (sign ?? plain);
}

/**
 * Names a clef.
 *
 * @param clef - the clef of the file
 * @returns the clef as ABC names it, e.g. "treble-8" or "tenor"
 */
function clefName(clef: XmlNode): string {
  const sign = textOf(clef, "sign");
  const shift = numberOf(clef, "clef-octave-change", 0);
  const tenor = sign === "C" && numberOf(clef, "line", 0) === TENOR_LINE;
  const name = tenor ? "tenor" : (CLEFS[sign] ?? CLEFS.G);
  const octave = shift > 0 ? "+8" : "-8";
  return name + (shift === 0 ? "" : octave);
}

/** A measure without any note, in a key. */
function emptyMeasure(fifths: number): ScoreMeasure {
  return {
    fifths,
    fields: [],
    repeatStart: false,
    ending: "",
    closing: BAR,
    newLine: false,
    layers: [],
  };
}

/** A rest without a length and without anything at it. */
function emptyEvent(): ScoreEvent {
  return {
    rest: true,
    hidden: false,
    pitches: [],
    length: { num: 0, den: 1 },
    tuplet: null,
    tupletEnd: false,
    graces: [],
    slurStarts: 0,
    slurStops: 0,
    marks: [],
    chordSymbol: "",
    lyrics: {},
    beamed: false,
  };
}
