/**
 * What was copied in the note editor: a piece of ABC text, kept for as
 * long as the page is open, so it can be pasted into any open tune.
 *
 * @module
 */
import type { Edit, TextRange } from "./score-commands";

let copied = "";

/**
 * Remembers an element of a tune for pasting.
 *
 * @param abc - the ABC text of the tune
 * @param range - where the element stands in it
 */
export function copyElement(abc: string, range: TextRange): void {
  copied = abc.slice(range.start, range.end).trim();
}

/** Whether there is anything to paste. */
export function hasCopiedElement(): boolean {
  return copied !== "";
}

/**
 * Writes the remembered element behind another one.
 *
 * @param abc - the ABC text of the tune
 * @param range - where the element stands that it goes behind
 * @returns the new text with the cursor on what was pasted - null if
 *   nothing was copied yet
 */
export function pasteElement(abc: string, range: TextRange): Edit | null {
  const before = abc.slice(0, range.end);
  const gap = /\s$/.test(before) ? "" : " ";
  return copied === ""
    ? null
    : {
        abc: `${before}${gap}${copied} ${abc.slice(range.end)}`,
        cursor: before.length + gap.length,
      };
}
