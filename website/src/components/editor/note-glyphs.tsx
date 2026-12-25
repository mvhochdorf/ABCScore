/**
 * Small drawings of notes and signs for the buttons of the note editor.
 *
 * @module
 */
import type { ReactElement, ReactNode } from "react";

/** What a drawing can show. */
export type GlyphKind =
  | "whole"
  | "half"
  | "quarter"
  | "eighth"
  | "sixteenth"
  | "dotted"
  | "rest"
  | "tie"
  | "beam";

const STEM = <path d="M13.4 24.5V5" strokeWidth="1.4" stroke="currentColor" />;

const FLAG = (
  <path
    d="M13.4 5c.8 4.6 6.6 5.6 4.6 12"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
  />
);

const FULL_HEAD = (
  <ellipse cx="9" cy="25" rx="4.8" ry="3.4" transform="rotate(-20 9 25)" />
);

const OPEN_HEAD = (
  <ellipse
    cx="9"
    cy="25"
    rx="4.2"
    ry="2.9"
    transform="rotate(-20 9 25)"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
  />
);

/** The parts of every drawing, on a field 24 wide and 32 high. */
const GLYPHS: Record<GlyphKind, ReactNode> = {
  whole: (
    <ellipse
      cx="12"
      cy="20"
      rx="5.4"
      ry="3.4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    />
  ),
  half: (
    <>
      {OPEN_HEAD}
      {STEM}
    </>
  ),
  quarter: (
    <>
      {FULL_HEAD}
      {STEM}
    </>
  ),
  eighth: (
    <>
      {FULL_HEAD}
      {STEM}
      {FLAG}
    </>
  ),
  sixteenth: (
    <>
      {FULL_HEAD}
      {STEM}
      {FLAG}
      <g transform="translate(0 5)">{FLAG}</g>
    </>
  ),
  dotted: (
    <>
      {FULL_HEAD}
      {STEM}
      <circle cx="18.5" cy="25" r="1.7" />
    </>
  ),
  rest: (
    <path
      d="m9.5 6 5.5 6.5-4 5 5 6.5c-4-1.8-7.5 0.5-4 4.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  tie: (
    <>
      <ellipse cx="6" cy="15" rx="3.6" ry="2.6" transform="rotate(-20 6 15)" />
      <ellipse
        cx="18"
        cy="15"
        rx="3.6"
        ry="2.6"
        transform="rotate(-20 18 15)"
      />
      <path
        d="M5 21q7 6 14 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </>
  ),
  beam: (
    <>
      <ellipse cx="6" cy="25" rx="3.6" ry="2.6" transform="rotate(-20 6 25)" />
      <ellipse
        cx="17"
        cy="23"
        rx="3.6"
        ry="2.6"
        transform="rotate(-20 17 23)"
      />
      <path
        d="M9.3 24.5V8M20.3 22.5V6"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path d="M9.3 8l11-2" stroke="currentColor" strokeWidth="3.2" />
    </>
  ),
};

/** A note or a sign, drawn in the colour of the text around it. */
export function NoteGlyph({ kind }: { kind: GlyphKind }): ReactElement {
  return (
    <svg
      viewBox="0 0 24 32"
      className="h-7 w-5"
      fill="currentColor"
      aria-hidden="true"
    >
      {GLYPHS[kind]}
    </svg>
  );
}
