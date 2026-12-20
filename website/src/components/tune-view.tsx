/**
 * One open tune: its voices, its sheet music and the controls that play it.
 *
 * @module
 */
"use client";

import * as abcjs from "abcjs";
import type { ReactElement } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { TempoControl } from "@/components/tempo-control";
import type { PlayerStatus } from "@/components/transport-bar";
import { TransportBar } from "@/components/transport-bar";
import { VoiceSettings } from "@/components/voice-settings";
import { parseAbcHeader } from "@/lib/abc-header";
import type { VoiceChoice, VoiceState } from "@/lib/abc-voices";
import {
  applyVoiceChoices,
  mutedIndexes,
  resolveVoices,
} from "@/lib/abc-voices";
import { durationSeconds } from "@/lib/playback-time";
import type { PlaybackSettings } from "@/lib/score-playback";
import { ScorePlayback } from "@/lib/score-playback";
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

/** CSS class of the notes sounding right now (see globals.css). */
const PLAYING_CLASS = "note-playing";

/**
 * How long the sheet stops following the notes after the user scrolled,
 * in milliseconds - so looking around while it plays is possible.
 */
const FOLLOW_PAUSE = 4000;

/** Space around the sheet music inside its card, in pixels. */
const SHEET_PADDING = 16;

const AUDIO_ERROR =
  "Die Wiedergabe konnte nicht gestartet werden. Bitte Internetverbindung prüfen - die Instrumentenklänge werden beim ersten Abspielen geladen.";

type TuneViewProps = {
  /** The ABC text of the tune. */
  abc: string;
  /** What the tempo of this tune is remembered under. */
  storageKey: string;
};

/**
 * Draws a tune and plays it.
 *
 * @remarks
 * Holds the state of one tune only - give it a new `key` for another tune.
 * Voice choices and the tempo live in the browser's storage.
 */
export function TuneView({ abc, storageKey }: TuneViewProps): ReactElement {
  const stored = useStoredSettings();
  const header = useMemo(() => parseAbcHeader(abc), [abc]);
  const voices = useMemo(
    () => resolveVoices(header.voices, stored.voices, stored.defaultProgram),
    [header, stored.voices, stored.defaultProgram],
  );
  const drawnAbc = useMemo(() => applyVoiceChoices(abc, voices), [abc, voices]);
  const [sheet, setSheet] = useState<Sheet>({ kind: "pending" });
  const [status, setStatus] = useState<PlayerStatus>("stopped");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const paperRef = useRef<HTMLDivElement>(null);
  /** When the user last scrolled by hand, on the clock of the page. */
  const scrolledAt = useRef(-Infinity);
  const playbackRef = useRef<ScorePlayback | null>(null);
  const resumeRef = useRef<Resume | null>(null);
  const latestRef = useRef<Latest>({ tempo: null, mutedVoices: [] });

  const naturalTempo = sheet.kind === "ready" ? sheet.naturalTempo : 0;
  const totalBeats = sheet.kind === "ready" ? sheet.totalBeats : 0;
  const tempoChoice = stored.tempos[storageKey] ?? null;
  const tempo = tempoChoice ?? naturalTempo;
  const mutedVoices = mutedIndexes(voices);
  const disabled = sheet.kind !== "ready";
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
  });

  useEffect(() => {
    const paper = paperRef.current;
    const resume = resumeRef.current;
    resumeRef.current = null;
    let playback: ScorePlayback | null = null;
    if (paper) {
      const [tune] = abcjs.renderAbc(paper, drawnAbc, {
        responsive: "resize",
        add_classes: true,
        paddingtop: SHEET_PADDING,
        paddingbottom: SHEET_PADDING,
        paddingleft: SHEET_PADDING,
        paddingright: SHEET_PADDING,
      });
      if (tune && tune.lines.length > 0) {
        playback = new ScorePlayback(tune, {
          onNotes: createHighlighter(
            () => performance.now() - scrolledAt.current > FOLLOW_PAUSE,
          ),
          onProgress: setProgress,
          onFinished: () => setStatus("stopped"),
        });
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
    return () => {
      playback?.dispose();
      playbackRef.current = null;
    };
  }, [drawnAbc]);

  function play(settings: PlaybackSettings): void {
    const playback = playbackRef.current;
    if (playback) {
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

  return (
    <main className="flex min-h-[calc(100dvh-5rem)] flex-col gap-4 pb-4">
      <VoiceSettings
        voices={voices}
        onChange={changeVoice}
        onChangeAllPrograms={changeAllPrograms}
      />

      <div className="border-line bg-paper flex-1 overflow-hidden rounded-xl border shadow-sm">
        <div ref={paperRef} className="score-sheet" />
        {sheet.kind === "empty" ? (
          <p className="text-ink-soft p-8 text-center">
            In dieser Datei wurden keine Noten in ABC-Notation gefunden.
          </p>
        ) : null}
      </div>

      <section
        aria-label="Wiedergabe"
        className="border-line bg-paper sticky bottom-4 flex flex-col gap-3 rounded-xl border p-4 shadow-lg"
      >
        <TransportBar
          status={status}
          progress={progress}
          duration={durationSeconds(totalBeats, tempo)}
          disabled={disabled}
          onPlay={() => play({ tempo, mutedVoices })}
          onPause={pause}
          onStop={stop}
          onSeek={(fraction) => playbackRef.current?.seek(fraction)}
        />
        <TempoControl
          tempo={tempo}
          naturalTempo={naturalTempo}
          disabled={disabled}
          onChange={changeTempo}
        />
        {error ? (
          <p role="alert" className="text-accent-strong text-sm">
            {error}
          </p>
        ) : null}
      </section>
    </main>
  );
}

/**
 * Starts a playback and reports how that went.
 *
 * @param playback - what to start
 * @param settings - how to play
 * @param setStatus - told "loading", then "playing" or "stopped"
 * @param setError - told what went wrong, or nothing
 */
function startPlayback(
  playback: ScorePlayback,
  settings: PlaybackSettings,
  setStatus: (status: PlayerStatus) => void,
  setError: (message: string) => void,
): void {
  setStatus("loading");
  setError("");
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
 * Marks the sounding notes in the sheet and keeps them in view.
 *
 * @param following - tells whether the sheet may scroll to the notes now
 * @returns a function to call with the notes sounding now
 */
function createHighlighter(
  following: () => boolean,
): (elements: Element[]) => void {
  let marked: Element[] = [];
  return (elements) => {
    marked.forEach((element) => element.classList.remove(PLAYING_CLASS));
    elements.forEach((element) => element.classList.add(PLAYING_CLASS));
    if (following()) {
      elements[0]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    marked = elements;
  };
}
