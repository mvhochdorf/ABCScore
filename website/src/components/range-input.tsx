/**
 * A slider that a finger cannot move by accident while scrolling the page.
 *
 * @module
 */
"use client";

import { useRef } from "react";
import type { PointerEvent, ReactElement } from "react";

type RangeInputProps = {
  value: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  className?: string;
  onChange: (value: number) => void;
};

/** Width of the knob as the browsers draw it, in pixels. */
const KNOB_WIDTH = 16;
/** How far from the middle of the knob a finger still takes hold of it. */
const GRAB_RADIUS = 24;

/**
 * A range input for mouse, keyboard and touch.
 *
 * @remarks
 * A finger has to start on the knob to move it. A touch anywhere else on
 * the track is left to the page, so that scrolling over a slider does not
 * change its value. Mouse and keyboard work as usual.
 */
export function RangeInput({
  value,
  min,
  max,
  step = 1,
  disabled,
  className,
  onChange,
}: RangeInputProps): ReactElement {
  /** Whether the gesture going on may change the value. */
  const armed = useRef(true);

  function takeHold(event: PointerEvent<HTMLInputElement>): void {
    armed.current =
      event.pointerType !== "touch" ||
      Math.abs(event.clientX - knobCentre(event.currentTarget, value)) <=
        GRAB_RADIUS;
  }

  function letGo(): void {
    armed.current = true;
  }

  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onPointerDown={takeHold}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onChange={(event) => {
        // Without a call the input stays controlled at its old value.
        if (armed.current) {
          onChange(Number(event.target.value));
        }
      }}
      className={`touch-pan-y ${className ?? ""}`}
    />
  );
}

/**
 * Where the knob of a slider is on the screen.
 *
 * @param input - the slider
 * @param value - the value it shows
 * @returns the horizontal middle of the knob, in viewport pixels
 */
function knobCentre(input: HTMLInputElement, value: number): number {
  const box = input.getBoundingClientRect();
  const min = Number(input.min);
  const span = Number(input.max) - min;
  const share = span > 0 ? (value - min) / span : 0;
  return box.left + KNOB_WIDTH / 2 + share * (box.width - KNOB_WIDTH);
}
