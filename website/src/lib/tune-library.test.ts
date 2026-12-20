/**
 * Tests for splitting files into tunes and searching them.
 *
 * @module
 */
import { describe, expect, it } from "vitest";
import type { Tune } from "./tune-library";
import { searchTunes, sortTunes, tunesOfFile } from "./tune-library";

function tune(title: string, composer = "", fileName = "file.abc"): Tune {
  return { id: `${fileName}#${title}`, fileName, title, composer, abc: "" };
}

describe("tunesOfFile", () => {
  it("reads a file with one tune", () => {
    const tunes = tunesOfFile("a.abc", "X:1\nT:Scale\nC:Me\nK:C\nCDEF|\n");
    expect(tunes).toEqual([
      {
        id: "a.abc#0",
        fileName: "a.abc",
        title: "Scale",
        composer: "Me",
        abc: "X:1\nT:Scale\nC:Me\nK:C\nCDEF|\n",
      },
    ]);
  });

  it("splits a tunebook and drops the text before the first tune", () => {
    const text = "%abc-2.1\n\nX:1\nT:One\nK:C\nC|\n\nX:2\nT:Two\nK:C\nD|";
    const tunes = tunesOfFile("book.abc", text);
    expect(tunes.map((entry) => entry.title)).toEqual(["One", "Two"]);
    expect(tunes[1].id).toBe("book.abc#1");
    expect(tunes[1].abc).toBe("X:2\nT:Two\nK:C\nD|\n");
  });

  it("falls back to the file name as title", () => {
    expect(tunesOfFile("sub/x.abc", "X:1\nK:C\nC|")[0].title).toBe("sub/x.abc");
  });

  it("ignores a byte order mark and empty files", () => {
    expect(tunesOfFile("a.abc", "\uFEFFX:1\nT:Bom\nK:C\nC|")[0].title).toBe(
      "Bom",
    );
    expect(tunesOfFile("a.abc", "  \n")).toEqual([]);
  });
});

describe("searchTunes", () => {
  const tunes = [
    tune("Alle Jahre wieder", "Friedrich Silcher"),
    tune("Stille Nacht", "Franz Gruber", "weihnachten/stille.abc"),
    tune("Böhmischer Traum", "Norbert Gälle"),
  ];

  it("finds everything for an empty query", () => {
    expect(searchTunes(tunes, "  ")).toHaveLength(3);
  });

  it("searches title, composer and file name, ignoring case", () => {
    expect(searchTunes(tunes, "JAHRE")[0].title).toBe("Alle Jahre wieder");
    expect(searchTunes(tunes, "gruber")[0].title).toBe("Stille Nacht");
    expect(searchTunes(tunes, "weihnachten")[0].title).toBe("Stille Nacht");
  });

  it("needs every word to match", () => {
    expect(searchTunes(tunes, "stille gruber")).toHaveLength(1);
    expect(searchTunes(tunes, "stille silcher")).toHaveLength(0);
  });

  it("ignores accents", () => {
    expect(searchTunes(tunes, "bohmischer galle")).toHaveLength(1);
    expect(searchTunes(tunes, "Böhmischer")).toHaveLength(1);
  });
});

describe("sortTunes", () => {
  it("orders by title, umlauts next to their base letter", () => {
    const sorted = sortTunes([
      tune("Zum Schluss"),
      tune("Ärger"),
      tune("Abend"),
    ]);
    expect(sorted.map((entry) => entry.title)).toEqual([
      "Abend",
      "Ärger",
      "Zum Schluss",
    ]);
  });
});
