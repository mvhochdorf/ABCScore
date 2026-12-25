/**
 * German texts of the "editor" part of the note editor.
 *
 * @module
 */

/** The texts, by their key - every key starts with "editor.". */
export const EDITOR_DE = {
  // The view of one tune.
  "editor.view.audioError":
    "Die Wiedergabe konnte nicht gestartet werden. Bitte Internetverbindung prüfen - die Instrumentenklänge werden beim ersten Abspielen geladen.",
  "editor.view.fileContent": "Dateiinhalt",
  "editor.view.textWidth": "Breite des ABC-Texts",
  "editor.view.textWidthHint":
    "Ziehen ändert die Breite, Doppelklick setzt sie zurück",
  "editor.view.showToolbar": "Notenleiste aufklappen",
  "editor.view.toolbarPill": "Noten",
  "editor.view.noNotes":
    "In dieser Datei wurden keine Noten in ABC-Notation gefunden.",
  "editor.view.instruments": "Instrumente",
  "editor.view.hideInstruments": "Instrumente einklappen",
  "editor.view.showInstruments": "Instrumente aufklappen",

  // The menu of a right click on the sheet.
  "editor.menu.cut": "Ausschneiden",
  "editor.menu.cutShortcut": "Strg+X",
  "editor.menu.copy": "Kopieren",
  "editor.menu.copyShortcut": "Strg+C",
  "editor.menu.paste": "Einfügen",
  "editor.menu.pasteShortcut": "Strg+V",
  "editor.menu.remove": "Entfernen",
  "editor.menu.removeShortcut": "Entf",
  "editor.menu.playFromHere": "Ab hier abspielen",

  // What is wrong with the text, listed below it.
  "editor.problems.errors": "Fehler: {count}",
  "editor.problems.warnings": "Warnungen: {count}",
  "editor.problems.fixAll": "Alle beheben",
  "editor.problems.fix.remove": "Zeichen entfernen",
  "editor.problems.fix.fillRest": "Mit Pause auffüllen",
  "editor.problems.fix.splitBar": "Taktstrich einfügen",
  "editor.problems.measureLong": "Takt zu lang: {found} statt {expected}",
  "editor.problems.measureShort": "Takt zu kurz: {found} statt {expected}",

  // The ABC text and the texts typed on the sheet.
  "editor.text.label": "ABC-Text der Datei",
  "editor.heading.title": "Titel",
  "editor.heading.composer": "Komponist",

  // The bar of signs above the sheet.
  "editor.toolbar.label": "Noten bearbeiten",
  "editor.toolbar.hide": "Notenleiste einklappen",
  "editor.toolbar.palette": "Palette",
  "editor.toolbar.paletteHint": "Palette über dem Notenbild auf- und zuklappen",
  "editor.toolbar.sixteenth": "Sechzehntelnote (Taste 3)",
  "editor.toolbar.eighth": "Achtelnote (Taste 4)",
  "editor.toolbar.quarter": "Viertelnote (Taste 5)",
  "editor.toolbar.half": "Halbe Note (Taste 6)",
  "editor.toolbar.whole": "Ganze Note (Taste 7)",
  "editor.toolbar.dot": "Punktierung (Taste .)",
  "editor.toolbar.rest": "Pause (Taste 0 oder P)",
  "editor.toolbar.tie": "Haltebogen zur nächsten Note (Taste T)",
  "editor.toolbar.beam":
    "Mit der nächsten Note verbinden oder trennen (Taste J)",
  "editor.toolbar.delete": "Auswahl löschen (Entf)",
  "editor.toolbar.undo": "Rückgängig (Strg + Z)",
  "editor.toolbar.redo": "Wiederherstellen (Strg + Y)",
  "editor.toolbar.group.length": "Notenwert",
  "editor.toolbar.group.value": "Punktierung und Pause",
  "editor.toolbar.group.join": "Bögen und Balken",
  "editor.toolbar.group.delete": "Löschen",
  "editor.toolbar.group.history": "Verlauf",

  // Accidentals, in the bar and in the palette.
  "editor.accidental.group": "Versetzungszeichen",
  "editor.accidental.flat": "Be (Taste -)",
  "editor.accidental.natural": "Auflösungszeichen (Taste N)",
  "editor.accidental.sharp": "Kreuz (Taste #)",

  // The palette.
  "editor.palette.label": "Paletten",
  "editor.palette.group.notes": "Noten",
  "editor.palette.group.keys": "Tonarten",
  "editor.palette.group.meters": "Taktarten",
  "editor.palette.group.tempo": "Tempo",
  "editor.palette.group.pitch": "Tonhöhe",
  "editor.palette.group.bars": "Taktstriche",
  "editor.palette.group.voices": "Stimmen",
  "editor.palette.note.c": "C",
  "editor.palette.note.d": "D",
  "editor.palette.note.e": "E",
  "editor.palette.note.f": "F",
  "editor.palette.note.g": "G",
  "editor.palette.note.a": "A",
  "editor.palette.note.b": "H",
  "editor.palette.writeNote":
    "Note {name} schreiben (Taste {name}, mit Umschalt in den Akkord)",
  "editor.palette.key.c": "C",
  "editor.palette.key.g": "G",
  "editor.palette.key.d": "D",
  "editor.palette.key.a": "A",
  "editor.palette.key.e": "E",
  "editor.palette.key.f": "F",
  "editor.palette.key.bFlat": "B",
  "editor.palette.key.eFlat": "Es",
  "editor.palette.key.aFlat": "As",
  "editor.palette.key.aMinor": "a-Moll",
  "editor.palette.key.eMinor": "e-Moll",
  "editor.palette.key.dMinor": "d-Moll",
  "editor.palette.keyExample": "z. B. Gm",
  "editor.palette.meterExample": "z. B. 5/4",
  "editor.palette.tempoExample": "z. B. 1/4=96",
  "editor.palette.choice": "{group}: {value}",
  "editor.palette.ownValue": "Eigener Wert",
  "editor.palette.pitchUp": "Einen Ton höher (Pfeil hoch)",
  "editor.palette.pitchDown": "Einen Ton tiefer (Pfeil runter)",
  "editor.palette.octaveUp": "Eine Oktave höher (Strg + Pfeil hoch)",
  "editor.palette.octaveDown": "Eine Oktave tiefer (Strg + Pfeil runter)",
  "editor.palette.bar": "Taktstrich",
  "editor.palette.barHint": "Taktstrich hinter die Auswahl setzen (Taste |)",
  "editor.palette.measure": "+ Takt",
  "editor.palette.measureHint":
    "Leeren Takt hinter diesem Takt einfügen (Taste M)",
  "editor.palette.addVoice": "+ Stimme",
  "editor.palette.addVoiceHint":
    "Eine weitere Stimme mit leeren Takten anhängen",
  "editor.palette.hintSelected":
    "Buchstaben schreiben Noten: über eine Pause, sonst hinter die Auswahl. Die Note lässt sich auch mit der Maus ziehen.",
  "editor.palette.hintNothingSelected":
    "Eine Note, Pause oder einen Taktstrich im Notenbild anklicken, um sie zu bearbeiten.",

  // The playback row.
  "editor.transport.label": "Wiedergabe",
  "editor.transport.rewind": "Zum Anfang",
  "editor.transport.measureBack": "Einen Takt zurück",
  "editor.transport.measureOn": "Einen Takt vor",
  "editor.transport.play": "Abspielen",
  "editor.transport.playHint": "Abspielen (Leertaste)",
  "editor.transport.pause": "Pause",
  "editor.transport.pauseHint": "Pause (Leertaste)",
  "editor.transport.loading": "Lädt",
  "editor.transport.tempo": "Tempo",
  "editor.transport.tempoHint": "Tempo in Schlägen pro Minute",
  "editor.transport.naturalTempo": "Tempo des Stücks ({tempo})",
  "editor.transport.undo": "Rückgängig (Strg+Z)",
  "editor.transport.redo": "Wiederherstellen (Strg+Y)",

  // The voices of a tune and their instruments.
  "editor.voices.label": "Stimmen",
  "editor.voices.unnamed": "Stimme {number}",
  "editor.voices.allInstrument": "Instrument für alle Stimmen",
  "editor.voices.mixed": "Gemischt",
  "editor.voices.muteLabel": "{name} stumm",
  "editor.voices.mute": "Stumm schalten",
  "editor.voices.unmute": "Ton einschalten",
  "editor.voices.instrumentFor": "Instrument für {name}",
  "editor.voices.drums": "Schlagzeug",
} as const;
