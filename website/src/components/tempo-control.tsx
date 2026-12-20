/**
 * The tempo slider of the player.
 *
 * @module
 */
import type { ReactElement } from "react";
import { RangeInput } from "@/components/range-input";

/** Slowest tempo the slider offers, in beats per minute. */
const MIN_TEMPO = 40;

/** Fastest tempo the slider offers, in beats per minute. */
const MAX_TEMPO = 240;

type TempoControlProps = {
  /** The tempo in beats per minute. */
  tempo: number;
  /** Tempo the tune asks for - what "Original" goes back to. */
  naturalTempo: number;
  disabled: boolean;
  onChange: (tempo: number) => void;
};

/** Tempo slider with the value and a way back to the tune's own tempo. */
export function TempoControl({
  tempo,
  naturalTempo,
  disabled,
  onChange,
}: TempoControlProps): ReactElement {
  return (
    <div className="flex items-center gap-2 text-sm">
      <label className="flex items-center gap-2">
        <span className="text-ink-soft">Tempo</span>
        <RangeInput
          min={Math.min(MIN_TEMPO, naturalTempo)}
          max={Math.max(MAX_TEMPO, naturalTempo)}
          value={tempo}
          disabled={disabled}
          onChange={onChange}
          className="w-40"
        />
        <span className="w-8 text-right tabular-nums">{tempo}</span>
      </label>
      <button
        type="button"
        disabled={disabled || tempo === naturalTempo}
        onClick={() => onChange(naturalTempo)}
        className="text-accent underline-offset-2 hover:underline disabled:invisible"
      >
        Original
      </button>
    </div>
  );
}
