/**
 * One open file: its ABC text on the left, on the right the sheet music
 * drawn from it with the tools that edit it, and the controls that play it.
 *
 * @module
 */
"use client";

import * as abcjs from "abcjs";
import type {
  CSSProperties,
  MouseEvent,
  PointerEvent,
  ReactElement,
  Ref,
} from "react";
import { createPortal } from "react-dom";
import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ContextMenuState } from "@/components/context-menu";
import { CONTEXT_LINE, ContextMenu } from "@/components/context-menu";
import { HeadingInput } from "@/components/editor/heading-input";
import type { Heading } from "@/components/editor/heading-input";
import { NoteToolbar } from "@/components/editor/note-toolbar";
import { Palette } from "@/components/editor/palette";
import { AbcText } from "@/components/editor/abc-text";
import { findAbcProblems } from "@/lib/editor/abc-problems";
import { useDelayedValue } from "@/lib/use-delayed-value";
import type { PlayerStatus } from "@/components/transport-bar";
import { TransportStrip } from "@/components/transport-strip";
import { VoiceSettings } from "@/components/voice-settings";
import { parseAbcHeader } from "@/lib/abc-header";
import type { VoiceChoice, VoiceState } from "@/lib/abc-voices";
import {
  drawVoiceChoices,
  mutedIndexes,
  resolveVoices,
  toSource,
} from "@/lib/abc-voices";
import type { FieldLetter } from "@/lib/editor/abc-fields";
import { readField, withNewVoice, writeField } from "@/lib/editor/abc-fields";
import { commandForKey } from "@/lib/editor/key-commands";
import {
  copyElement,
  hasCopiedElement,
  pasteElement,
} from "@/lib/editor/note-clipboard";
import type { Command, TextRange } from "@/lib/editor/score-commands";
import { pitchAt, restAt, runCommand } from "@/lib/editor/score-commands";
import type { ScoreItem } from "@/lib/editor/score-items";
import {
  closingBar,
  itemAt,
  measureCount,
  neighbour,
  scoreItems,
} from "@/lib/editor/score-items";
import { readStorage, writeStorage } from "@/lib/browser-storage";
import type { MessageKey } from "@/lib/i18n/messages";
import { useTranslation } from "@/lib/i18n/use-translation";
import { durationSeconds } from "@/lib/playback-time";
import type { PlaybackSettings } from "@/lib/score-playback";
import { ScorePlayback } from "@/lib/score-playback";
import {
  readPreferences,
  serverPreferences,
  subscribePreferences,
} from "@/lib/preferences";
import { updateSettings } from "@/lib/stored-settings";
import { useStoredSettings } from "@/lib/use-stored-settings";

/** What drawing the tune resulted in. */
type Sheet =
  | { kind: "pending" }
  | { kind: "empty" }
  | { kind: "ready"; naturalTempo: number; totalBeats: number };

/** Where to pick up after the sheet was drawn anew. */
type Resume = {
  /** Position in the tune, from 0 to 1. */
  progress: number;
  playing: boolean;
};

/** The settings the next playback starts with, minus the tune's own tempo. */
type Latest = {
  /** Beats per minute, or null for the tempo of the tune. */
  tempo: number | null;
  mutedVoices: number[];
};

/** A state of the tune the editor can go back to. */
type Step = {
  abc: string;
  /** A place inside the selected element, null without a selection. */
  cursor: number | null;
};

/** The steps to undo and to redo, the nearest last and first. */
/** What the menus of the program can ask of the shown tune. */
export type TuneViewHandle = {
  undo: () => void;
  redo: () => void;
  /** Carries out a command on the selected element. */
  run: (command: Command) => void;
  addVoice: () => void;
  /** Rewrites the whole tune as one step that can be undone. */
  rewrite: (change: (abc: string) => string) => void;
  /** Puts the widths of text and sheet back to where they started. */
  resetLayout: () => void;
};

export type History = {
  past: Step[];
  future: Step[];
};

/** What the keyboard and the sheet call - always the latest functions. */
type Actions = {
  onKey: (event: KeyboardEvent) => void;
  /** An element was clicked, and maybe dragged up or down by some steps. */
  onPick: (item: ScoreItem, draggedSteps: number) => void;
};

/** CSS class of the notes sounding right now (see globals.css). */
const PLAYING_CLASS = "note-playing";

/** CSS class of the element the editor has selected (see globals.css). */
const SELECTED_CLASS = "note-selected";
/** Class of the box drawn behind the selected element. */
const SELECTION_BOX_CLASS = "selection-box";
/** How far that box reaches beyond the element, in units of the sheet. */
const SELECTION_BOX_MARGIN = 5;
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

/** How long the text must rest before it is checked, in milliseconds. */
const CHECK_DELAY = 500;

/** How long typing must rest before the sheet is drawn, in milliseconds. */
const DRAW_DELAY = 200;

/** The colour abcjs gives an element while it is clicked or dragged. */
const SELECTION_COLOR = "#1d6fd6";

/** How many steps back the editor remembers. */
const HISTORY_LIMIT = 200;

/** The text field with the ABC text of the tune. */
const ABC_TEXT = "textarea[data-abc-text]";

/** The keys that undo and redo, also while typing in the ABC text. */
const HISTORY_KEYS: readonly string[] = ["ctrl+z", "ctrl+y"];

/** How long a pause ends a run of typing that is undone as one step. */
const TYPING_RUN = 1000;

/** Where typing is meant for a field or the file list, not for the notes. */
const TYPING_FIELDS =
  'input, textarea, select, [data-explorer] *, [role="dialog"] *';

/** The texts of the sheet that can be typed right there, by their field. */
const HEADINGS: { letter: FieldLetter; selector: string }[] = [
  { letter: "T", selector: ".abcjs-title" },
  { letter: "C", selector: ".abcjs-composer" },
];

/** A menu of the program that is open right now. */
const OPEN_MENU = '[role="menu"]';

/** What is remembered under whether the instruments are folded open. */
const VOICES_KEY = "abcscore.voices-open";

/** What stays in place above and below the sheet and covers its edges. */
const TOP_COVER = "[data-sheet-top]";
const BOTTOM_COVER = "[data-sheet-bottom]";

/** What the share of the ABC text in the width is remembered under. */
const SHARE_KEY = "abcscore.text-share";

/** The share of the ABC text in the width beside the sheet, in percent. */
const TEXT_SHARE = { initial: 40, least: 15, most: 75 };

/** A whole, in percent. */
const PERCENT = 100;

/** The values of overflow that make an element scroll its content. */
const SCROLLING = ["auto", "scroll"];

/** No part of the text sounds. */
const NOTHING: readonly TextRange[] = [];

/** The colour abcjs draws in - the one of the text around the sheet. */
const DRAWN_COLOR = "currentColor";

/** The history of a tune nobody has changed yet. */
export const NO_HISTORY: History = { past: [], future: [] };

/**
 * How long the sheet stops following the notes after the user scrolled,
 * in milliseconds - so looking around while it plays is possible.
 */
const FOLLOW_PAUSE = 4000;

/** Space around the sheet music inside its card, in pixels. */
const SHEET_PADDING = 16;

/** How the remark looks that the text is not what the file holds. */
const VIEW_NOTE =
  "border-accent bg-accent/10 text-accent-strong mb-1 flex shrink-0 flex-wrap items-center gap-2 rounded-md border px-3 py-1 text-xs font-semibold";

/** Key of what is said when the sound does not start. */
const AUDIO_ERROR: MessageKey = "editor.view.audioError";

type TuneViewProps = {
  /** The ABC text of the tune. */
  abc: string;
  /** Semitones the tune sounds above what the text says - zero or less
   * for a text written for a transposing instrument. */
  soundShift: number;
  /** A remark that the text is not what the file holds, e.g. because it
   * is shown for a transposing instrument - empty for none. */
  viewNote: string;
  /** What the button says that shows the text of the file again. */
  viewResetLabel: string;
  /** The user wants to see the text as the file holds it. */
  onViewReset: () => void;
  /** What the tempo of this tune is remembered under. */
  storageKey: string;
  /** Whether the tune has changes that are not saved yet. */
  dirty: boolean;
  /** What can be undone and redone - kept by the caller with the tune. */
  history: History;
  /** The user changed the tune. */
  onChange: (abc: string) => void;
  onHistory: (history: History) => void;
  onSave: () => void;
  /** Tells whether a note, a rest or a bar line is selected. */
  onSelection: (selected: boolean) => void;
  /** Whether the bar of note signs, with its palette, is folded up. */
  toolbarHidden: boolean;
  /** The user folded the bar of note signs up (true) or open. */
  onToolbarHidden: (hidden: boolean) => void;
  /** Where the buttons of the playback are shown - null for nowhere. */
  transportSlot: HTMLElement | null;
  /** Lets the caller reach the commands of the editor. */
  ref?: Ref<TuneViewHandle>;
};

/**
 * Draws a tune, plays it and lets the user edit it.
 *
 * @remarks
 * Holds the state of one tune only - give it a new `key` for another tune.
 * The tune and its history belong to the caller, so they outlive the view.
 * Voice choices and the tempo live in the browser's storage. The tune
 * itself belongs to the caller: every edit is reported, nothing is saved
 * here.
 */
export function TuneView({
  abc,
  soundShift,
  viewNote,
  viewResetLabel,
  onViewReset,
  storageKey,
  dirty,
  history,
  onChange,
  onHistory,
  onSave,
  transportSlot,
  onSelection,
  toolbarHidden,
  onToolbarHidden,
  ref,
}: TuneViewProps): ReactElement {
  const t = useTranslation();
  const stored = useStoredSettings();
  const preferences = useSyncExternalStore(
    subscribePreferences,
    readPreferences,
    serverPreferences,
  );
  const header = useMemo(() => parseAbcHeader(abc), [abc]);
  const voices = useMemo(
    () => resolveVoices(header.voices, stored.voices, stored.defaultProgram),
    [header, stored.voices, stored.defaultProgram],
  );
  /** The text as the user last typed it, null if it never was typed. */
  const [typed, setTyped] = useState<string | null>(null);
  const restedAbc = useDelayedValue(abc, DRAW_DELAY);
  // Drawing is heavy: while the user types, the sheet waits for a pause.
  // What the tools change is drawn at once - they work on the sheet.
  const sheetAbc = typed === abc ? restedAbc : abc;
  // Read from the text of the sheet, so that typing alone changes nothing.
  const sheetVoices = useMemo(
    () =>
      resolveVoices(
        parseAbcHeader(sheetAbc).voices,
        stored.voices,
        stored.defaultProgram,
      ),
    [sheetAbc, stored.voices, stored.defaultProgram],
  );
  const drawn = useMemo(
    () => drawVoiceChoices(sheetAbc, sheetVoices),
    [sheetAbc, sheetVoices],
  );
  // Checking is heavy, so it waits until the typing pauses.
  const checkedAbc = useDelayedValue(abc, CHECK_DELAY);
  const problems = useMemo(() => findAbcProblems(checkedAbc), [checkedAbc]);
  const [cursor, setCursor] = useState<number | null>(null);
  /** Whether the instruments are folded open, as chosen in this view. */
  const [voicesToggled, setVoicesToggled] = useState<boolean | null>(null);
  const voicesStored = useSyncExternalStore(
    subscribeToNothing,
    readVoicesOpen,
    () => true,
  );
  const voicesOpen = voicesToggled ?? voicesStored;
  /** Whether the palette lies open over the sheet. */
  const [paletteOpen, setPaletteOpen] = useState(false);
  /** The menu of a right click on the sheet, while it is open. */
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  /** The title or composer that is being typed on the sheet, if any. */
  const [heading, setHeading] = useState<Heading | null>(null);
  /** The parts of the ABC text that sound right now. */
  const [sounding, setSounding] = useState<readonly TextRange[]>(NOTHING);
  const [sheet, setSheet] = useState<Sheet>({ kind: "pending" });
  const [status, setStatus] = useState<PlayerStatus>("stopped");
  const [progress, setProgress] = useState(0);
  /** Key of what went wrong with the sound, null for nothing. */
  const [error, setError] = useState<MessageKey | null>(null);
  /** The share of the text as it was dragged while this tune is shown. */
  const [draggedShare, setDraggedShare] = useState<number | null>(null);
  const storedShare = useSyncExternalStore(
    subscribeToNothing,
    readStoredShare,
    () => TEXT_SHARE.initial,
  );
  const share = draggedShare ?? storedShare;
  const paperRef = useRef<HTMLDivElement>(null);
  /** Takes away the colour abcjs gives to what was clicked. */
  const unpickRef = useRef<() => void>(() => undefined);
  /** When the user last scrolled by hand, on the clock of the page. */
  const scrolledAt = useRef(-Infinity);
  const playbackRef = useRef<ScorePlayback | null>(null);
  const resumeRef = useRef<Resume | null>(null);
  const latestRef = useRef<Latest>({ tempo: null, mutedVoices: [] });
  /** Everything selectable of the sheet as it is drawn right now. */
  const itemsRef = useRef<ScoreItem[]>([]);
  const cursorRef = useRef<number | null>(null);
  /** When the user last typed in the text, on the clock of the page. */
  const typedAtRef = useRef(-Infinity);
  /** The drawn elements that carry the selection mark. */
  const markedRef = useRef<Element[]>([]);
  const actionsRef = useRef<Actions | null>(null);

  const naturalTempo = sheet.kind === "ready" ? sheet.naturalTempo : 0;
  const totalBeats = sheet.kind === "ready" ? sheet.totalBeats : 0;
  const tempoChoice = stored.tempos[storageKey] ?? null;
  const tempo = tempoChoice ?? naturalTempo;
  const mutedVoices = mutedIndexes(voices);
  const disabled = sheet.kind !== "ready";
  /** The voices as the instruments list them: those without a name numbered. */
  const shownVoices = voices.map((voice, index) =>
    header.voices[index].name
      ? voice
      : { ...voice, label: t("editor.voices.unnamed", { number: index + 1 }) },
  );
  const active = status === "playing" || status === "loading";

  // Runs before the drawing effect below, which starts from these values.
  useEffect(() => {
    function scrolled(): void {
      scrolledAt.current = performance.now();
    }
    window.addEventListener("wheel", scrolled, { passive: true });
    window.addEventListener("touchmove", scrolled, { passive: true });
    return () => {
      window.removeEventListener("wheel", scrolled);
      window.removeEventListener("touchmove", scrolled);
    };
  }, []);

  useEffect(() => {
    latestRef.current = { tempo: tempoChoice, mutedVoices };
    actionsRef.current = { onKey: pressKey, onPick: pick };
    cursorRef.current = cursor;
  });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      actionsRef.current?.onKey(event);
    }
    // Ahead of abcjs, which moves a focused note with the arrow keys itself.
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () =>
      window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, []);

  useEffect(() => {
    const paper = paperRef.current;
    const resume = resumeRef.current;
    resumeRef.current = null;
    let playback: ScorePlayback | null = null;
    let items: ScoreItem[] = [];
    if (paper) {
      const clicked: abcjs.ClickListener = (element, _n, _c, _a, drag) => {
        const start = toSource(drawn, element.startChar ?? -1);
        const item = items.find((candidate) => candidate.start === start);
        if (item) {
          actionsRef.current?.onPick(item, drag?.step ?? 0);
        }
      };
      const [tune] = abcjs.renderAbc(paper, drawn.abc, {
        responsive: "resize",
        add_classes: true,
        paddingtop: SHEET_PADDING,
        paddingbottom: SHEET_PADDING,
        paddingleft: SHEET_PADDING,
        paddingright: SHEET_PADDING,
        clickListener: clicked,
        selectTypes: ["note", "bar"],
        dragging: true,
        selectionColor: SELECTION_COLOR,
      });
      unpickRef.current = () =>
        paper
          .querySelectorAll(`[fill="${SELECTION_COLOR}"]`)
          .forEach((element) => element.setAttribute("fill", DRAWN_COLOR));
      if (tune && tune.lines.length > 0) {
        items = scoreItems(tune, (position) => toSource(drawn, position));
        playback = new ScorePlayback(
          tune,
          {
            onNotes: createHighlighter(
              () =>
                readPreferences().followPlayback &&
                performance.now() - scrolledAt.current > FOLLOW_PAUSE,
              (elements) => setSounding(rangesOf(items, elements)),
            ),
            onProgress: setProgress,
            onFinished: () => setStatus("stopped"),
          },
          soundShift,
        );
        const drawnTempo = Math.round(playback.naturalTempo);
        setSheet({
          kind: "ready",
          naturalTempo: drawnTempo,
          totalBeats: playback.totalBeats,
        });
        if (resume) {
          playback.seek(resume.progress);
        }
        if (resume?.playing) {
          const latest = latestRef.current;
          startPlayback(
            playback,
            {
              tempo: latest.tempo ?? drawnTempo,
              mutedVoices: latest.mutedVoices,
            },
            setStatus,
            setError,
          );
        }
      } else {
        setSheet({ kind: "empty" });
        setStatus("stopped");
      }
    }
    playbackRef.current = playback;
    itemsRef.current = items;
    markedRef.current = markSelection(items, cursorRef.current, []);
    return () => {
      playback?.dispose();
      playbackRef.current = null;
    };
  }, [drawn, soundShift]);

  useEffect(() => {
    markedRef.current = markSelection(
      itemsRef.current,
      cursor,
      markedRef.current,
    );
  }, [cursor]);

  const selected = cursor !== null;
  useEffect(() => {
    onSelection(selected);
    // Only the selection counts, not a new function of the caller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  function play(settings: PlaybackSettings): void {
    const playback = playbackRef.current;
    if (playback) {
      // While it plays only the sounding notes are marked.
      setCursor(null);
      unpickRef.current();
      startPlayback(playback, settings, setStatus, setError);
    }
  }

  function pause(): void {
    playbackRef.current?.pause();
    setStatus("paused");
  }

  function stop(): void {
    playbackRef.current?.stop();
    setStatus("stopped");
  }

  function changeTempo(next: number): void {
    updateSettings((settings) => {
      const tempos = { ...settings.tempos, [storageKey]: next };
      if (next === naturalTempo) {
        delete tempos[storageKey];
      }
      return { ...settings, tempos };
    });
    if (active) {
      play({ tempo: next, mutedVoices });
    }
  }

  function changeVoice(voice: VoiceState, change: Partial<VoiceChoice>): void {
    const next = voices.map((state) =>
      state.id === voice.id ? { ...state, ...change } : state,
    );
    if ("muted" in change) {
      if (active) {
        play({ tempo, mutedVoices: mutedIndexes(next) });
      }
    } else {
      // Hiding a voice or changing an instrument draws the sheet anew.
      resumeRef.current = { progress, playing: active };
    }
    updateSettings((settings) => ({
      ...settings,
      voices: {
        ...settings.voices,
        [voice.key]: {
          hidden: voice.hidden,
          muted: voice.muted,
          program: voice.program,
          ...change,
        },
      },
    }));
  }

  function changeAllPrograms(program: number): void {
    resumeRef.current = { progress, playing: active };
    updateSettings((settings) => ({
      ...settings,
      defaultProgram: program,
      voices: Object.fromEntries(
        Object.entries(settings.voices).map(([key, choice]) => [
          key,
          { ...choice, program },
        ]),
      ),
    }));
  }

  /**
   * The user typed: a run of typing without a pause is one step of the
   * history, as in any editor.
   */
  function commitTyped(next: string): void {
    const now = performance.now();
    const running = now - typedAtRef.current < TYPING_RUN;
    setTyped(next);
    if (running && history.past.length > 0) {
      onHistory({ past: history.past, future: [] });
      show({ abc: next, cursor: null });
    } else {
      commit(next, null);
    }
    typedAtRef.current = now;
  }

  /** The tune changes: the old state goes to the history. */
  function commit(next: string, nextCursor: number | null): void {
    typedAtRef.current = -Infinity;
    if (next !== abc) {
      onHistory({
        past: [...history.past, { abc, cursor }].slice(-HISTORY_LIMIT),
        future: [],
      });
      show({ abc: next, cursor: nextCursor });
    }
  }

  /** Puts a state of the tune on the sheet - the sound stops for it. */
  function show(step: Step): void {
    resumeRef.current = { progress, playing: false };
    if (active) {
      setStatus("paused");
    }
    setCursor(step.cursor);
    onChange(step.abc);
  }

  function undo(): void {
    typedAtRef.current = -Infinity;
    const step = history.past.at(-1);
    if (step) {
      onHistory({
        past: history.past.slice(0, -1),
        future: [{ abc, cursor }, ...history.future],
      });
      show(step);
    }
  }

  function redo(): void {
    typedAtRef.current = -Infinity;
    const [step, ...future] = history.future;
    if (step) {
      onHistory({ past: [...history.past, { abc, cursor }], future });
      show(step);
    }
  }

  /** Carries out a command on an element - the selected one if none given. */
  function execute(command: Command, on?: ScoreItem): void {
    const items = itemsRef.current;
    const item = on ?? itemAt(items, cursor);
    if (item) {
      let target = item;
      let prepared = command;
      if (command.kind === "measure") {
        target = closingBar(items, item);
      } else if (command.kind === "letter") {
        prepared = { ...command, near: pitchBefore(abc, items, item) };
        // Writing goes on over the rests that follow, as long as there are.
        target = command.chord ? item : (restAfter(abc, items, item) ?? item);
      }
      const edit = runCommand(abc, target, prepared);
      if (edit) {
        commit(edit.abc, edit.cursor);
      }
    }
  }

  function pick(item: ScoreItem, draggedSteps: number): void {
    setCursor(item.start);
    seekTo(item);
    if (draggedSteps !== 0) {
      // abcjs counts down the page, the staff counts up.
      execute({ kind: "pitch", steps: -draggedSteps }, item);
    }
  }

  /** Selects the element before or after the selected one. */
  function move(offset: number): void {
    const items = itemsRef.current;
    const item = itemAt(items, cursor);
    const next = item ? neighbour(items, item, offset) : null;
    if (next) {
      setCursor(next.start);
      seekTo(next);
    }
  }

  /** A click on the title or the composer of the sheet: it can be typed. */
  function editHeading(event: MouseEvent<HTMLDivElement>): void {
    const frame = event.currentTarget.getBoundingClientRect();
    const found = HEADINGS.map(({ letter, selector }) => ({
      letter,
      text:
        event.target instanceof Element ? event.target.closest(selector) : null,
    })).find((candidate) => candidate.text !== null);
    const place = found?.text?.getBoundingClientRect();
    if (found && place) {
      setHeading({
        letter: found.letter,
        value: readField(abc, found.letter),
        top: place.top - frame.top,
        height: place.height,
      });
    }
  }

  function addVoice(): void {
    commit(withNewVoice(abc, measureCount(itemsRef.current)), null);
  }

  useImperativeHandle(ref, () => ({
    undo,
    redo,
    run: (command) => execute(command),
    addVoice,
    rewrite: (change) => commit(change(abc), null),
    resetLayout: resetShare,
  }));

  /** Folds the instruments open or shut and remembers that. */
  function toggleVoices(): void {
    setVoicesToggled(!voicesOpen);
    writeStorage(VOICES_KEY, String(!voicesOpen));
  }

  /** The handle between the ABC text and the sheet is dragged. */
  function resize(event: PointerEvent<HTMLDivElement>): void {
    const frame = event.currentTarget.parentElement?.getBoundingClientRect();
    if (frame && event.currentTarget.hasPointerCapture(event.pointerId)) {
      setDraggedShare(
        limitedShare(((event.clientX - frame.left) / frame.width) * PERCENT),
      );
    }
  }

  function resetShare(): void {
    setDraggedShare(TEXT_SHARE.initial);
    writeStorage(SHARE_KEY, String(TEXT_SHARE.initial));
  }

  /** The user clicked into the ABC text: that place is selected. */
  function placeCaret(position: number): void {
    setCursor(position);
    seekTo(itemAt(itemsRef.current, position));
  }

  /** Moves the playback to an element - a bar line stands for what follows. */
  function seekTo(item: ScoreItem | null): void {
    const playback = playbackRef.current;
    const sounding = [item, item && neighbour(itemsRef.current, item, 1)]
      .map((candidate) => candidate?.elements[0])
      .map((element) => (element ? playback?.positionOf(element) : null))
      .find((position) => typeof position === "number");
    if (typeof sounding === "number") {
      playback?.seek(sounding);
    }
  }

  /** Remembers the selected element - and takes it out, if it is cut. */
  function copy(cut: boolean, on?: ScoreItem): void {
    const item = on ?? itemAt(itemsRef.current, cursor);
    if (item) {
      copyElement(abc, item);
      if (cut) {
        execute({ kind: "delete" }, item);
      }
    }
  }

  /** Writes what was copied behind the selected element. */
  function paste(on?: ScoreItem): void {
    const item = on ?? itemAt(itemsRef.current, cursor);
    const edit = item ? pasteElement(abc, item) : null;
    if (edit) {
      commit(edit.abc, edit.cursor);
    }
  }

  /** A right click on a note, a rest or a bar line: what to do with it. */
  function openMenu(event: MouseEvent<HTMLDivElement>): void {
    // The box around an element counts: its lines are too thin to hit.
    const item = itemsRef.current.find((candidate) =>
      candidate.elements.some((element) => {
        const box = element.getBoundingClientRect();
        return (
          event.clientX >= box.left &&
          event.clientX <= box.right &&
          event.clientY >= box.top &&
          event.clientY <= box.bottom
        );
      }),
    );
    event.preventDefault();
    if (item) {
      setCursor(item.start);
      setMenu({
        x: event.clientX,
        y: event.clientY,
        items: [
          {
            label: t("editor.menu.cut"),
            shortcut: t("editor.menu.cutShortcut"),
            onSelect: () => copy(true, item),
          },
          {
            label: t("editor.menu.copy"),
            shortcut: t("editor.menu.copyShortcut"),
            onSelect: () => copy(false, item),
          },
          {
            label: t("editor.menu.paste"),
            shortcut: t("editor.menu.pasteShortcut"),
            disabled: !hasCopiedElement(),
            onSelect: () => paste(item),
          },
          {
            label: t("editor.menu.remove"),
            shortcut: t("editor.menu.removeShortcut"),
            onSelect: () => execute({ kind: "delete" }, item),
          },
          CONTEXT_LINE,
          {
            label: t("editor.menu.playFromHere"),
            onSelect: () => {
              seekTo(item);
              play({ tempo, mutedVoices });
            },
          },
        ],
      });
    }
  }

  function pressKey(event: KeyboardEvent): void {
    const typing =
      event.target instanceof HTMLElement &&
      (event.target.isContentEditable || event.target.matches(TYPING_FIELDS));
    const inAbcText =
      event.target instanceof HTMLElement && event.target.matches(ABC_TEXT);
    const control = event.ctrlKey || event.metaKey;
    const shortcut = `${control ? "ctrl+" : ""}${event.key.toLowerCase()}`;
    let handled = false;
    if (shortcut === "ctrl+s") {
      handled = true;
      if (dirty) {
        onSave();
      }
    } else if (inAbcText && !event.altKey && HISTORY_KEYS.includes(shortcut)) {
      // The steps of the browser know nothing of fixes and tools, so the
      // text field shares the history of the program.
      handled = true;
      (shortcut === "ctrl+z" && !event.shiftKey ? undo : redo)();
    } else if (!typing && !event.altKey) {
      handled = true;
      switch (shortcut) {
        case "ctrl+z":
          (event.shiftKey ? redo : undo)();
          break;
        case "ctrl+y":
          redo();
          break;
        case "ctrl+c":
          copy(false);
          break;
        case "ctrl+x":
          copy(true);
          break;
        case "ctrl+v":
          paste();
          break;
        case "arrowleft":
          move(-1);
          break;
        case "arrowright":
          move(1);
          break;
        case "escape":
          // With a menu open the key only closes that menu.
          if (document.querySelector(OPEN_MENU) === null) {
            setCursor(null);
          }
          break;
        default: {
          const command = commandForKey(event.key, control, event.shiftKey);
          handled = command !== null && cursor !== null;
          if (command && handled) {
            execute(command);
          }
        }
      }
    }
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  function changeField(letter: FieldLetter, value: string): void {
    const next = writeField(abc, letter, value);
    // The header grows or shrinks in front of the selected element.
    const shift = next.length - abc.length;
    commit(next, cursor === null ? null : cursor + shift);
  }

  return (
    <main className="flex min-h-full flex-col gap-3">
      <div
        style={{ "--text-share": `${share}%` } as CSSProperties}
        className="flex flex-1 flex-col gap-4 xl:grid xl:grid-cols-[var(--text-share)_auto_minmax(0,1fr)] xl:items-start xl:gap-0"
      >
        <section
          aria-label={t("editor.view.fileContent")}
          className="flex h-96 flex-col xl:sticky xl:top-0 xl:h-[calc(100dvh-7.5rem)]"
        >
          {viewNote ? (
            <ViewNote
              text={viewNote}
              resetLabel={viewResetLabel}
              onReset={onViewReset}
            />
          ) : null}
          <AbcText
            abc={abc}
            lineNumbers={preferences.lineNumbers}
            coloured={preferences.syntaxColors}
            following={preferences.followPlayback}
            sounding={sounding}
            problems={problems}
            problemsFresh={checkedAbc === abc}
            onChange={commitTyped}
            onFix={(text) => commit(text, null)}
            onCaret={placeCaret}
          />
        </section>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t("editor.view.textWidth")}
          title={t("editor.view.textWidthHint")}
          onPointerDown={(event) =>
            event.currentTarget.setPointerCapture(event.pointerId)
          }
          onPointerMove={resize}
          onPointerUp={() => writeStorage(SHARE_KEY, String(share))}
          onDoubleClick={resetShare}
          className="bg-line hover:bg-accent active:bg-accent sticky top-0 mx-1.5 hidden h-[calc(100dvh-7.5rem)] w-1 cursor-col-resize touch-none rounded-full transition-colors xl:block"
        />

        <div className="flex min-w-0 flex-col gap-4">
          {toolbarHidden ? (
            // Folded up it takes no room: only a small button over the sheet.
            <div data-sheet-top className="sticky top-0 z-20 -mb-4 h-0">
              <button
                type="button"
                title={t("editor.view.showToolbar")}
                onClick={() => onToolbarHidden(false)}
                className="border-line bg-paper hover:border-accent hover:text-accent absolute left-2 flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium shadow-md top-2"
              >
                {t("editor.view.toolbarPill")}
                <span aria-hidden="true">»</span>
              </button>
            </div>
          ) : (
            <div
              data-sheet-top
              className="bg-desk sticky -top-3 z-20 -mt-3 pt-3"
            >
              <NoteToolbar
                selected={cursor !== null}
                canUndo={history.past.length > 0}
                canRedo={history.future.length > 0}
                onCommand={(command) => execute(command)}
                onUndo={undo}
                onRedo={redo}
                paletteOpen={paletteOpen}
                onTogglePalette={() => setPaletteOpen(!paletteOpen)}
                onHide={() => onToolbarHidden(true)}
              />
            </div>
          )}

          <div className="flex flex-col">
            {paletteOpen && !toolbarHidden ? (
              // Takes no room: the palette lies over the sheet and stays in
              // sight while the sheet scrolls.
              <div className="sticky top-14 z-10 h-0">
                <div className="absolute top-2 left-2 max-h-[calc(100dvh-13rem)] w-56 overflow-y-auto rounded-xl shadow-lg">
                  <Palette
                    abc={abc}
                    selected={cursor !== null}
                    onCommand={(command) => execute(command)}
                    onField={changeField}
                    onAddVoice={addVoice}
                  />
                </div>
              </div>
            ) : null}

            <div className="flex min-w-0 flex-1 flex-col gap-4">
              {viewNote ? (
                <ViewNote
                  text={viewNote}
                  resetLabel={viewResetLabel}
                  onReset={onViewReset}
                />
              ) : null}
              <div
                onClick={editHeading}
                onContextMenu={openMenu}
                className="border-line bg-paper relative overflow-hidden rounded-xl border shadow-sm"
              >
                <div ref={paperRef} className="score-sheet score-editing" />
                {menu ? (
                  <ContextMenu menu={menu} onClose={() => setMenu(null)} />
                ) : null}
                {heading ? (
                  <HeadingInput
                    heading={heading}
                    onDone={(value) => {
                      setHeading(null);
                      if (value !== null) {
                        changeField(heading.letter, value);
                      }
                    }}
                  />
                ) : null}
                {sheet.kind === "empty" ? (
                  <p className="text-ink-soft p-8 text-center">
                    {t("editor.view.noNotes")}
                  </p>
                ) : null}
              </div>

              {voicesOpen ? (
                <section
                  data-sheet-bottom
                  aria-label={t("editor.view.instruments")}
                  className="bg-desk sticky -bottom-3 z-10 -mb-3 pb-3"
                >
                  <button
                    type="button"
                    aria-expanded="true"
                    title={t("editor.view.hideInstruments")}
                    onClick={toggleVoices}
                    className="border-line bg-paper hover:bg-desk flex w-full items-center gap-2 rounded-t-xl border px-3 py-1.5 text-left text-sm font-medium"
                  >
                    <span aria-hidden="true">«</span>
                    {t("editor.view.instruments")}
                  </button>
                  <div className="border-line bg-paper max-h-[40dvh] overflow-y-auto rounded-b-xl border border-t-0">
                    <VoiceSettings
                      voices={shownVoices}
                      onChange={changeVoice}
                      onChangeAllPrograms={changeAllPrograms}
                    />
                  </div>
                </section>
              ) : (
                // Folded up it takes no room: a small button over the sheet.
                <div
                  data-sheet-bottom
                  className="sticky bottom-0 z-10 -mt-4 h-0"
                >
                  <button
                    type="button"
                    aria-expanded="false"
                    title={t("editor.view.showInstruments")}
                    onClick={toggleVoices}
                    className="border-line bg-paper hover:border-accent hover:text-accent absolute left-2 flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium shadow-md bottom-2"
                  >
                    {t("editor.view.instruments")}
                    <span aria-hidden="true">»</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {transportSlot
        ? createPortal(
            <TransportStrip
              status={status}
              progress={progress}
              duration={durationSeconds(totalBeats, tempo)}
              tempo={tempo}
              naturalTempo={naturalTempo}
              disabled={disabled}
              error={error ? t(error) : ""}
              onPlay={() => play({ tempo, mutedVoices })}
              onPause={pause}
              onRewind={stop}
              onStep={(direction) =>
                playbackRef.current?.stepMeasure(direction)
              }
              onTempo={changeTempo}
              canUndo={history.past.length > 0}
              canRedo={history.future.length > 0}
              onUndo={undo}
              onRedo={redo}
            />,
            transportSlot,
          )
        : null}
    </main>
  );
}

/** The remark that the text is not what the file holds, with the way back. */
function ViewNote({
  text,
  resetLabel,
  onReset,
}: {
  text: string;
  resetLabel: string;
  onReset: () => void;
}): ReactElement {
  return (
    <div role="note" data-view-note className={VIEW_NOTE}>
      <span className="min-w-0 flex-1">{text}</span>
      <button
        type="button"
        onClick={onReset}
        className="border-accent bg-paper hover:bg-desk shrink-0 rounded border px-2 py-0.5 whitespace-nowrap"
      >
        {resetLabel}
      </button>
    </div>
  );
}

/**
 * Starts a playback and reports how that went.
 *
 * @param playback - what to start
 * @param settings - how to play
 * @param setStatus - told "loading", then "playing" or "stopped"
 * @param setError - told the key of what went wrong, or null for nothing
 */
function startPlayback(
  playback: ScorePlayback,
  settings: PlaybackSettings,
  setStatus: (status: PlayerStatus) => void,
  setError: (message: MessageKey | null) => void,
): void {
  setStatus("loading");
  setError(null);
  playback.play(settings).then(
    (started) => {
      if (started) {
        setStatus("playing");
      }
    },
    () => {
      setStatus("stopped");
      setError(AUDIO_ERROR);
    },
  );
}

/**
 * Moves the selection mark to the element at the cursor.
 *
 * @param items - everything selectable of the sheet
 * @param cursor - a place inside the element to select, or null
 * @param marked - the drawn elements that carry the mark so far
 * @returns the drawn elements that carry it now
 */
function markSelection(
  items: readonly ScoreItem[],
  cursor: number | null,
  marked: readonly Element[],
): Element[] {
  const next = itemAt(items, cursor)?.elements ?? [];
  marked.forEach((element) => element.classList.remove(SELECTED_CLASS));
  document
    .querySelectorAll(`.${SELECTION_BOX_CLASS}`)
    .forEach((box) => box.remove());
  next.forEach((element) => {
    element.classList.add(SELECTED_CLASS);
    drawSelectionBox(element);
  });
  if (next[0]) {
    keepInView(next[0], "instant");
  }
  return next;
}

/**
 * The rest a letter typed behind an element is written over.
 *
 * @param abc - the ABC text of the tune
 * @param items - everything selectable of the sheet
 * @param item - the selected element
 * @returns the rest right behind it, also across one bar line - null if
 *   the element is a rest itself or something else follows
 */
function restAfter(
  abc: string,
  items: readonly ScoreItem[],
  item: ScoreItem,
): ScoreItem | null {
  const next = neighbour(items, item, 1);
  const across =
    item.kind === "note" && next?.kind === "bar"
      ? neighbour(items, item, 2)
      : next;
  return !restAt(abc, item) && across && restAt(abc, across) ? across : null;
}

/**
 * The pitch to write the next note close to.
 *
 * @param abc - the ABC text of the tune
 * @param items - everything selectable of the sheet
 * @param item - the selected element
 * @returns the pitch of the nearest note up to there in its voice, in
 *   staff steps - null if there is none
 */
function pitchBefore(
  abc: string,
  items: readonly ScoreItem[],
  item: ScoreItem,
): number | null {
  const voice = items.filter((other) => other.voice === item.voice);
  let pitch: number | null = null;
  for (const other of voice.slice(0, voice.indexOf(item) + 1).reverse()) {
    pitch ??= pitchAt(abc, other);
  }
  return pitch;
}

/**
 * Marks the sounding notes in the sheet and keeps them in view.
 *
 * @param following - tells whether the sheet may scroll to the notes now
 * @returns a function to call with the notes sounding now
 */
function createHighlighter(
  following: () => boolean,
  onChange: (elements: Element[]) => void,
): (elements: Element[]) => void {
  let marked: Element[] = [];
  return (elements) => {
    marked.forEach((element) => element.classList.remove(PLAYING_CLASS));
    elements.forEach((element) => element.classList.add(PLAYING_CLASS));
    const [first] = elements;
    if (first && following()) {
      keepInView(first, "smooth");
    }
    marked = elements;
    onChange(elements);
  };
}

/**
 * Puts a coloured box behind a drawn element, so it is found at a glance.
 *
 * @param element - the selected element of the sheet
 */
function drawSelectionBox(element: Element): void {
  if (element instanceof SVGGraphicsElement) {
    const place = element.getBBox();
    const box = document.createElementNS(SVG_NAMESPACE, "rect");
    box.setAttribute("class", SELECTION_BOX_CLASS);
    box.setAttribute("x", String(place.x - SELECTION_BOX_MARGIN));
    box.setAttribute("y", String(place.y - SELECTION_BOX_MARGIN));
    box.setAttribute("width", String(place.width + 2 * SELECTION_BOX_MARGIN));
    box.setAttribute("height", String(place.height + 2 * SELECTION_BOX_MARGIN));
    box.setAttribute("rx", String(SELECTION_BOX_MARGIN));
    element.parentNode?.insertBefore(box, element);
  }
}

/**
 * Scrolls the sheet so that an element of it can be seen as a whole.
 *
 * @remarks
 * Only what scrolls the sheet is moved, never the page around it. What
 * stays in place above and below the sheet does not count as in sight. An
 * element that is in sight stays where it is; one that is not goes to the
 * middle, so a new line of the sheet comes with the lines that follow.
 *
 * @param element - the element to show
 * @param behavior - whether the sheet glides there or is there at once
 */
function keepInView(element: Element, behavior: ScrollBehavior): void {
  let frame = element.parentElement;
  while (frame && !SCROLLING.includes(getComputedStyle(frame).overflowY)) {
    frame = frame.parentElement;
  }
  const top = Math.max(
    frame?.getBoundingClientRect().top ?? 0,
    document.querySelector(TOP_COVER)?.getBoundingClientRect().bottom ?? 0,
  );
  const bottom = Math.min(
    frame?.getBoundingClientRect().bottom ?? window.innerHeight,
    document.querySelector(BOTTOM_COVER)?.getBoundingClientRect().top ??
      window.innerHeight,
  );
  const place = element.getBoundingClientRect();
  if (place.top < top || place.bottom > bottom) {
    (frame ?? window).scrollBy({
      top: (place.top + place.bottom - top - bottom) / 2,
      behavior,
    });
  }
}

/**
 * Where the drawn elements stand in the ABC text.
 *
 * @param items - everything selectable of the sheet
 * @param elements - drawn elements, as the playback reports them
 * @returns the text ranges of the elements they belong to
 */
function rangesOf(
  items: readonly ScoreItem[],
  elements: readonly Element[],
): TextRange[] {
  return items
    .filter((item) => item.elements.some((own) => elements.includes(own)))
    .map(({ start, end }) => ({ start, end }));
}

/** Keeps the share of the ABC text within what leaves both sides usable. */
function limitedShare(share: number): number {
  return Math.min(TEXT_SHARE.most, Math.max(TEXT_SHARE.least, share));
}

/** Whether the instruments were left folded open - yes to start with. */
function readVoicesOpen(): boolean {
  return readStorage(VOICES_KEY) !== "false";
}

/** The share of the ABC text the user chose last, in percent. */
function readStoredShare(): number {
  const stored = Number(readStorage(SHARE_KEY));
  return stored > 0 ? limitedShare(stored) : TEXT_SHARE.initial;
}

/** For values that never change while the page is open. */
function subscribeToNothing(): () => void {
  return () => undefined;
}
