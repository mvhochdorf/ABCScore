/**
 * The text of an ABC file with line numbers beside it, as in a code editor.
 *
 * @module
 */
"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { ReactElement, UIEvent } from "react";
import { ProblemList } from "@/components/editor/problem-list";
import { highlightAbc } from "@/lib/editor/abc-highlight";
import type { AbcToken } from "@/lib/editor/abc-highlight";
import { fixAbcProblems } from "@/lib/editor/abc-problems";
import type {
  AbcFix,
  AbcProblem,
  AbcProblemSeverity,
} from "@/lib/editor/abc-problems";
import type { TextRange } from "@/lib/editor/score-commands";
import { useTranslation } from "@/lib/i18n/use-translation";

type AbcTextProps = {
  /** The whole text of the file. */
  abc: string;
  /** Whether the number of every line stands beside the text. */
  lineNumbers: boolean;
  /** Whether the parts of the text are coloured by what they are. */
  coloured: boolean;
  /** Whether the text scrolls to what sounds. */
  following: boolean;
  /** The parts of the text that sound right now, to be marked. */
  sounding: readonly TextRange[];
  /** What is wrong with the text, to be underlined and listed. */
  problems: readonly AbcProblem[];
  /** Whether the problems belong to the text as it is right now. */
  problemsFresh: boolean;
  /** The user typed: the new text. */
  onChange: (abc: string) => void;
  /** The user chose a fix: the text with it. */
  onFix: (abc: string) => void;
  /** The user clicked into the text: the position of the caret. */
  onCaret: (position: number) => void;
};

/** What separates two lines of the text. */
const LINE_BREAK = "\n";

/** Type and line height, the same for the numbers and for the text. */
const TYPE = "font-mono text-sm leading-5";

/** The height of a line of that type, in rem. */
const LINE_HEIGHT = 1.25;

/** What fills the underline of a problem: it is drawn under blanks. */
const UNDERLINED_BLANK = "\u00a0";

/** No problems to mark. */
const NO_PROBLEMS: readonly AbcProblem[] = [];

/** Where a mark stands: in lines from the top, in characters from the left. */
type Mark = { line: number; column: number; length: number };

/**
 * A text field for the ABC text with the number of every line to its left.
 *
 * @remarks
 * Lines never wrap, so a number always stands beside its own line. The
 * numbers follow when the text is scrolled. What sounds is marked over
 * the text and kept in view. What is wrong is underlined with a wave and
 * listed below the text.
 */
export function AbcText({
  abc,
  lineNumbers,
  coloured,
  following,
  sounding,
  problems,
  problemsFresh,
  onChange,
  onFix,
  onCaret,
}: AbcTextProps): ReactElement {
  const t = useTranslation();
  const gutterRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const colourRef = useRef<HTMLPreElement>(null);
  const lines = useMemo(
    () => (coloured ? highlightAbc(abc) : []),
    [abc, coloured],
  );
  const textRef = useRef<HTMLTextAreaElement>(null);
  /** The text as the user last typed it here. */
  const typedRef = useRef(abc);

  // A text that changed without typing (undo, a fix, a tool) would leave
  // the caret at its end - it belongs where the change is.
  useLayoutEffect(() => {
    const text = textRef.current;
    if (text && abc !== typedRef.current) {
      if (document.activeElement === text) {
        const at = changeEnd(typedRef.current, abc);
        text.setSelectionRange(at, at);
      }
      typedRef.current = abc;
    }
  }, [abc]);
  const marks = sounding.map((range) => markOf(abc, range));
  // Marks of an older text would stand at the wrong places.
  const marked = problemsFresh ? problems : NO_PROBLEMS;
  const severities = useMemo(() => lineSeverities(marked), [marked]);
  const lineCount = abc.split(LINE_BREAK).length;

  /** Puts the fix of a problem into the text. */
  function applyFix(fix: AbcFix): void {
    onFix(abc.slice(0, fix.start) + fix.text + abc.slice(fix.end));
  }

  /** Selects a problem in the text and brings it into view. */
  function showProblem(problem: AbcProblem): void {
    const text = textRef.current;
    const mark = layerRef.current?.querySelector<HTMLElement>(
      `[data-problem="${problem.start}"]`,
    );
    if (text) {
      text.focus();
      text.setSelectionRange(problem.start, problem.end);
      if (mark) {
        centre(text, mark);
      }
      onCaret(problem.start);
    }
  }

  function followScroll(event: UIEvent<HTMLTextAreaElement>): void {
    const { scrollLeft, scrollTop } = event.currentTarget;
    if (gutterRef.current) {
      gutterRef.current.scrollTop = scrollTop;
    }
    const moved = `translate(${-scrollLeft}px, ${-scrollTop}px)`;
    if (layerRef.current) {
      layerRef.current.style.transform = moved;
    }
    if (colourRef.current) {
      colourRef.current.style.transform = moved;
    }
  }

  useEffect(() => {
    const text = textRef.current;
    const mark =
      layerRef.current?.querySelector<HTMLElement>("[data-sounding]");
    if (text && mark && following) {
      centre(text, mark);
    }
  }, [sounding, following]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1">
      <div className="border-line focus-within:border-accent bg-paper flex min-h-0 flex-1 overflow-hidden rounded-md border">
        {lineNumbers ? (
          <div
            ref={gutterRef}
            aria-hidden="true"
            className={`text-ink-soft/70 border-line shrink-0 overflow-hidden border-r px-2 pt-2 pb-8 text-right whitespace-pre select-none ${TYPE}`}
          >
            <LineNumbers count={lineCount} severities={severities} />
          </div>
        ) : null}
        <div className="relative flex min-w-0 flex-1">
          {coloured ? (
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 overflow-hidden ${TYPE}`}
            >
              <pre ref={colourRef} className={`m-2 ${TYPE}`}>
                {lines.map((tokens, row) => (
                  <ColourLine key={row} tokens={tokens} />
                ))}
              </pre>
            </div>
          ) : null}
          <textarea
            ref={textRef}
            value={abc}
            wrap="off"
            spellCheck={false}
            aria-label={t("editor.text.label")}
            data-abc-text=""
            onChange={(event) => {
              typedRef.current = event.target.value;
              onChange(event.target.value);
            }}
            onClick={(event) => onCaret(event.currentTarget.selectionStart)}
            onScroll={followScroll}
            className={`relative min-h-0 min-w-0 flex-1 resize-none p-2 outline-none ${TYPE} ${
              coloured
                ? "caret-ink bg-transparent text-transparent"
                : "bg-paper"
            }`}
          />
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 overflow-hidden ${TYPE}`}
          >
            <div ref={layerRef} className="relative m-2">
              {[...severities].map(([line, severity]) => (
                <span
                  key={line}
                  className={`abc-problem-${severity} abc-problem-band absolute`}
                  style={{
                    top: `${(line - 1) * LINE_HEIGHT}rem`,
                    height: `${LINE_HEIGHT}rem`,
                  }}
                />
              ))}
              {marks.map((mark) => (
                <span
                  key={`${mark.line}:${mark.column}`}
                  data-sounding=""
                  className="bg-accent/30 absolute rounded-sm"
                  style={{
                    top: `${mark.line * LINE_HEIGHT}rem`,
                    left: `${mark.column}ch`,
                    width: `${mark.length}ch`,
                    height: `${LINE_HEIGHT}rem`,
                  }}
                />
              ))}
              {marked.map((problem) => {
                const mark = markOf(abc, problem);
                return (
                  <span
                    key={`${problem.kind}:${problem.start}`}
                    data-problem={problem.start}
                    className={`abc-problem-wave abc-problem-${problem.severity} absolute`}
                    style={{
                      top: `${mark.line * LINE_HEIGHT}rem`,
                      left: `${mark.column}ch`,
                    }}
                  >
                    {UNDERLINED_BLANK.repeat(Math.max(mark.length, 1))}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      {problems.length > 0 ? (
        <ProblemList
          problems={problems}
          fresh={problemsFresh}
          onPick={showProblem}
          onFix={applyFix}
          onFixAll={() => onFix(fixAbcProblems(abc, problems))}
        />
      ) : null}
    </div>
  );
}

type ColourLineProps = {
  /** The parts of one line of the text. */
  tokens: readonly AbcToken[];
};

/**
 * One coloured line of the text.
 *
 * @remarks
 * Drawn anew only if its parts changed: while the user types, all other
 * lines stay as they are, which keeps typing quick in a long tune.
 */
const ColourLine = memo(function ColourLine({
  tokens,
}: ColourLineProps): ReactElement {
  return (
    <span>
      {tokens.map((token, column) => (
        <span key={column} className={`abc-${token.kind}`}>
          {token.text}
        </span>
      ))}
      {LINE_BREAK}
    </span>
  );
}, sameTokens);

type LineNumbersProps = {
  /** How many lines the text has. */
  count: number;
  /** The severity of every line with a problem, by its number from 1. */
  severities: ReadonlyMap<number, AbcProblemSeverity>;
};

/** The numbers of all lines - those of a line with a problem coloured. */
const LineNumbers = memo(function LineNumbers({
  count,
  severities,
}: LineNumbersProps): ReactElement {
  return (
    <>
      {Array.from({ length: count }, (_line, index) => {
        const severity = severities.get(index + 1);
        return (
          <span
            key={index}
            className={
              severity
                ? `abc-problem-${severity} abc-problem-text font-bold`
                : undefined
            }
          >
            {index + 1}
            {LINE_BREAK}
          </span>
        );
      })}
    </>
  );
});

/**
 * Tells whether a line is made of the same parts as before.
 *
 * @param before - the line as it is drawn
 * @param after - the line as it would be drawn
 * @returns true if nothing changed
 */
function sameTokens(before: ColourLineProps, after: ColourLineProps): boolean {
  return (
    before.tokens.length === after.tokens.length &&
    before.tokens.every(
      (token, index) =>
        token.kind === after.tokens[index].kind &&
        token.text === after.tokens[index].text,
    )
  );
}

/**
 * Scrolls the text so that a mark is seen, unless it is in view already.
 *
 * @remarks
 * Works with the place of the mark in its layer, not on the screen: the
 * layer only follows the text field after the field has told its scroll.
 *
 * @param text - the text field
 * @param mark - the mark lying over the text
 */
function centre(text: HTMLTextAreaElement, mark: HTMLElement): void {
  const layer = mark.offsetParent as HTMLElement | null;
  const top = (layer?.offsetTop ?? 0) + mark.offsetTop;
  const left = (layer?.offsetLeft ?? 0) + mark.offsetLeft;
  const inside =
    top >= text.scrollTop &&
    top + mark.offsetHeight <= text.scrollTop + text.clientHeight &&
    left >= text.scrollLeft &&
    left + mark.offsetWidth <= text.scrollLeft + text.clientWidth;
  if (!inside) {
    // The line of the mark goes to the middle, its column into view.
    text.scrollTop = top - (text.clientHeight - mark.offsetHeight) / 2;
    text.scrollLeft = left - (text.clientWidth - mark.offsetWidth) / 2;
  }
}

/**
 * Finds where a change of a text ends.
 *
 * @param before - the text before the change
 * @param after - the text after it
 * @returns the place in the new text behind what is new
 */
function changeEnd(before: string, after: string): number {
  const shorter = Math.min(before.length, after.length);
  let same = 0;
  while (same < shorter && before[same] === after[same]) {
    same++;
  }
  let tail = 0;
  while (
    tail < shorter - same &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) {
    tail++;
  }
  return after.length - tail;
}

/**
 * Finds the lines with a problem.
 *
 * @param problems - the problems of the text
 * @returns the worst severity of every such line, by its number from 1
 */
function lineSeverities(
  problems: readonly AbcProblem[],
): Map<number, AbcProblemSeverity> {
  const severities = new Map<number, AbcProblemSeverity>();
  for (const problem of problems) {
    if (severities.get(problem.line) !== "error") {
      severities.set(problem.line, problem.severity);
    }
  }
  return severities;
}

/**
 * Where a part of the text stands, without the blanks around it.
 *
 * @param abc - the whole text
 * @param range - the part to mark
 * @returns its line, its column and its length - up to the end of its line
 */
function markOf(abc: string, range: TextRange): Mark {
  const part = abc.slice(range.start, range.end);
  const start = range.start + part.length - part.trimStart().length;
  const [first = ""] = part.trim().split(LINE_BREAK);
  const before = abc.slice(0, start);
  return {
    line: before.split(LINE_BREAK).length - 1,
    column: start - before.lastIndexOf(LINE_BREAK) - 1,
    length: first.length,
  };
}
