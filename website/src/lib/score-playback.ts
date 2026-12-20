/**
 * Playing a rendered tune: the synthesizer and the clock that follows it.
 *
 * @module
 */
import * as abcjs from "abcjs";
import type { MidiBuffer, NoteTimingEvent, TuneObject } from "abcjs";

/** How a tune is to be played. */
export type PlaybackSettings = {
  /** Beats per minute. */
  tempo: number;
  /** Indexes of the voices that stay silent, counting the drawn voices. */
  mutedVoices: readonly number[];
};

/** What a playback reports while it runs. */
export type PlaybackListener = {
  /** The notes sounding now changed - empty when nothing sounds. */
  onNotes: (elements: Element[]) => void;
  /** The position moved, as a fraction of the tune from 0 to 1. */
  onProgress: (fraction: number) => void;
  /** The tune was played to its end. */
  onFinished: () => void;
};

/** Progress reports per beat, so the position moves smoothly. */
const BEAT_SUBDIVISIONS = 4;

/**
 * Plays one tune that abcjs has drawn.
 *
 * @remarks
 * The sound is rendered ahead for a given set of settings. Changing them
 * renders it again and continues at the same position.
 */
export class ScorePlayback {
  /** Tempo the tune asks for, in beats per minute. */
  readonly naturalTempo: number;

  /** Length of the tune in beats, whatever the tempo. */
  readonly totalBeats: number;

  private synth: MidiBuffer | null = null;
  private timer: abcjs.TimingCallbacks | null = null;
  /** The settings the current sound was rendered for. */
  private renderedFor = "";
  private position = 0;
  private running = false;
  /** Counts the commands, so an outdated asynchronous one can give up. */
  private command = 0;

  /**
   * @param tune - the tune, already drawn by `renderAbc`
   * @param listener - told about notes, progress and the end
   */
  constructor(
    private readonly tune: TuneObject,
    private readonly listener: PlaybackListener,
  ) {
    this.naturalTempo = tune.getBpm();
    tune.setTiming(this.naturalTempo);
    this.totalBeats = tune.getTotalBeats() ?? 0;
  }

  /**
   * Starts or continues playing, rendering the sound first if needed.
   *
   * @param settings - how to play; may differ from the last call
   * @returns whether the tune is playing now - false if another command
   *   came in while the sound was prepared
   * @throws if the browser cannot play audio or the sounds fail to load
   */
  async play(settings: PlaybackSettings): Promise<boolean> {
    const command = ++this.command;
    const key = JSON.stringify(settings);
    if (key !== this.renderedFor) {
      this.halt();
      const synth = await renderSound(this.tune, settings);
      if (command === this.command) {
        this.synth = synth;
        this.timer = this.createTimer(settings.tempo);
        this.renderedFor = key;
        this.moveTo(this.position);
      }
    }
    if (command === this.command && !this.running) {
      await abcjs.synth.activeAudioContext().resume();
    }
    if (command === this.command && !this.running) {
      this.synth?.start();
      this.timer?.start();
      this.running = true;
    }
    return command === this.command && this.running;
  }

  /** Stops the sound and keeps the position. */
  pause(): void {
    this.command++;
    if (this.running) {
      this.timer?.pause();
      this.synth?.pause();
      this.running = false;
    }
  }

  /** Stops the sound and goes back to the beginning. */
  stop(): void {
    this.command++;
    this.halt();
    this.rewind();
  }

  /**
   * Jumps to a position, playing or not.
   *
   * @param fraction - the position in the tune, from 0 to 1
   */
  seek(fraction: number): void {
    this.position = fraction;
    this.moveTo(fraction);
    this.listener.onProgress(fraction);
  }

  /** Stops everything - the playback is not to be used afterwards. */
  dispose(): void {
    this.command++;
    this.halt();
    this.synth = null;
    this.timer = null;
  }

  /** Silences the sound and the clock, wherever they are. */
  private halt(): void {
    if (this.running) {
      this.timer?.pause();
      this.synth?.stop();
      this.running = false;
    }
  }

  /** Puts sound, clock and listener back to the beginning. */
  private rewind(): void {
    this.position = 0;
    this.moveTo(0);
    this.listener.onNotes([]);
    this.listener.onProgress(0);
  }

  /** Moves the rendered sound and the clock, if there are any yet. */
  private moveTo(fraction: number): void {
    this.timer?.setProgress(fraction);
    this.synth?.seek(fraction);
  }

  private createTimer(tempo: number): abcjs.TimingCallbacks {
    return new abcjs.TimingCallbacks(this.tune, {
      qpm: tempo,
      beatSubdivisions: BEAT_SUBDIVISIONS,
      beatCallback: (beat, totalBeats) => this.reportBeat(beat, totalBeats),
      eventCallback: (event) => this.reportEvent(event),
    });
  }

  private reportBeat(beat: number, totalBeats: number): void {
    // The clock also reports when it is moved; only a running one counts,
    // or a seek would be answered with the (coarser) beat position.
    if (this.running && totalBeats > 0) {
      this.position = Math.min(1, beat / totalBeats);
      this.listener.onProgress(this.position);
    }
  }

  /** A note starts - or, without an event, the tune is over. */
  private reportEvent(event: NoteTimingEvent | null): undefined {
    if (event) {
      this.listener.onNotes((event.elements ?? []).flat());
    } else {
      this.halt();
      this.rewind();
      this.listener.onFinished();
    }
    return undefined;
  }
}

/** Loads the instrument sounds and renders the tune into an audio buffer. */
async function renderSound(
  tune: TuneObject,
  settings: PlaybackSettings,
): Promise<MidiBuffer> {
  const synth = new abcjs.synth.CreateSynth();
  await synth.init({
    visualObj: tune,
    millisecondsPerMeasure: tune.millisecondsPerMeasure(settings.tempo),
    options: { voicesOff: [...settings.mutedVoices] },
  });
  await synth.prime();
  return synth;
}
