# ABCScore

Ein Musikplayer für Noten in [ABC-Notation](https://abcnotation.com/): zeigt
die Noten an und spielt sie im Browser ab.

- Abspielen, Pause, Stopp, Springen im Stück
- Tempo, Instrument und einzelne Stimmen ein-/ausschalten
- Die gerade klingenden Noten werden im Notenbild markiert
- Einen eigenen Ordner auf dem Computer öffnen: seine `.abc`-Dateien
  erscheinen als durchsuchbare Liste, lassen sich anlegen, umbenennen,
  löschen und speichern (Chrome oder Edge, nichts wird hochgeladen)
- Noten bearbeiten: Noten anklicken, mit Tastatur, Maus oder Werkzeugleiste
  ändern, Stimmen und Takte ergänzen, rückgängig machen
- Ohne Ordner: die Stücke aus `tunes/` als aufklappbare Beispiele
- Einzelne `.abc`-Dateien öffnen, bearbeiten und herunterladen

## Stücke ablegen

`.abc`-Dateien in den Ordner `tunes/` legen (Unterordner sind erlaubt, eine
Datei darf mehrere Stücke enthalten). Die Liste entsteht beim Bauen der Seite:
nach dem Push auf `main` sind neue Stücke online, lokal genügt ein Neuladen.

Unter `/wbs` gibt es dazu den Weihnachtsbläser-Simulator: die
Stücke, gespielt von einer Bläsergruppe, deren Tempo, Blasdruck, Übung,
Glühwein-Pegel und Wetter sich einstellen lassen.

## Noten bearbeiten

"Bearbeiten" blendet die Werkzeuge ein. Eine Note, Pause oder einen
Taktstrich anklicken, dann:

| Taste                | Wirkung                                      |
| -------------------- | -------------------------------------------- |
| `C D E F G A H`      | Note schreiben (über Pausen, sonst dahinter) |
| Umschalt + Buchstabe | Note in den Akkord setzen                    |
| Pfeil hoch / runter  | Tonhöhe, mit Strg eine Oktave                |
| Pfeil links / rechts | Auswahl wandert                              |
| `3 4 5 6 7`          | Sechzehntel, Achtel, Viertel, Halbe, Ganze   |
| `.`                  | Punktierung                                  |
| `#` / `-` / `N`      | Kreuz, Be, Auflösungszeichen                 |
| `0` oder `P`         | Pause                                        |
| `T` / `J`            | Haltebogen / Balken zur nächsten Note        |
| `\|` / `M`           | Taktstrich / leeren Takt einfügen            |
| Entf                 | löschen                                      |
| Strg + Z / Y / S     | rückgängig / wiederholen / speichern         |

Noten lassen sich auch mit der Maus nach oben und unten ziehen. Links steht
immer der ABC-Text der Datei, rechts die Vorschau: beides lässt sich
bearbeiten und folgt dem anderen.

Über dem Notenbild liegt eine Leiste mit Notenwerten, Pause,
Versetzungszeichen, Bogen und Balken; daneben eine Palette mit aufklappbaren
Gruppen (Stück, Noten, Tonarten, Taktarten, Tempo, Tonhöhe, Taktstriche,
Stimmen).

Oben liegt eine schmale Menüleiste mit den Menüs Datei, Bearbeiten,
Ansicht, Hinzufügen, Werkzeuge und Hilfe, daneben der Weg zum
Weihnachtsbläser-Simulator und Hell/Dunkel. Jede geöffnete Datei
bekommt einen Tab. Die Breite der Dateiliste lässt sich am Rand ziehen.

Im geöffneten Ordner zeigt die Liste links die Ordnerstruktur mit den
`.abc`-Dateien. Eine ausgewählte Datei löscht Entf (nach Rückfrage), F2
benennt sie um.

### Sprachen

Der Noteneditor spricht die Sprachen der Liste unter Bearbeiten - Einstellungen -
Allgemein - Sprache; die Voreinstellung folgt dem Browser. Geschrieben sind die
Texte auf Deutsch (`website/src/lib/i18n/de/`), die Übersetzungen liegen als
JSON-Dateien in `website/src/lib/i18n/translations/` und sind maschinell erzeugt -
Korrekturen einfach dort eintragen. Der Weihnachtsbläser-Simulator ist nur deutsch.

## Entwickeln

Voraussetzung: Node.js 20 oder neuer.

```sh
cd website
npm install
npm run dev      # http://localhost:3000
```

Unter Windows geht das auch per Doppelklick: `install.bat`, dann `start.bat`.

| Befehl              | Zweck                              |
| ------------------- | ---------------------------------- |
| `npm run dev`       | Entwicklungsserver                 |
| `npm run build`     | Statische Seite nach `website/out` |
| `npm run lint`      | ESLint                             |
| `npm run format`    | Prettier                           |
| `npm run typecheck` | TypeScript                         |
| `npm run test`      | Unit-Tests (Vitest)                |

Die Coding-Regeln stehen in [docs/coding-rules.md](docs/coding-rules.md).

## Aufbau

- `website/src/lib` - Logik ohne Oberfläche: ABC-Kopf lesen, Wiedergabe, Zeiten
- `website/src/lib/editor` - der Noteneditor: Noten zerlegen, Befehle, Tasten
- `website/src/components` - die Oberfläche (React)
- `website/src/app` - Seite und Layout (Next.js, statischer Export)

Notensatz und Klang kommen von [abcjs](https://www.abcjs.net/). Die
Instrumentenklänge lädt abcjs beim ersten Abspielen von
`paulrosen.github.io/midi-js-soundfonts` - dafür ist eine Internetverbindung
nötig.

## Veröffentlichen

Jeder Push auf `main` prüft das Projekt und veröffentlicht es auf GitHub Pages
(`.github/workflows/github-ci.yml`). Einmalig im Repository einstellen:
Settings - Pages - Source: "GitHub Actions".

## Windows-Programm

Den Noteneditor gibt es auch als Windows-Programm mit Setup. Die Hülle ist
[Tauri](https://tauri.app/) (`website/src-tauri`): ein kleines Rust-Programm,
das die exportierte Seite in einem Fenster mit WebView2 zeigt.

Voraussetzung: Rust (`winget install Rustlang.Rustup`) und die
C++-Buildtools von Visual Studio.

- Lokal bauen: `build-exe.bat` (oder `npm run desktop:build` in `website`).
  Das Setup liegt danach in `website/src-tauri/target/release/bundle/nsis`.
- Beim Push baut der Job `desktop` das Setup und legt es als Artefakt
  `ABCScore-Setup` am Lauf ab (GitHub - Actions - Lauf - Artifacts).
- `npm run desktop:dev` startet das Programm mit dem Entwicklungsserver.

Die Versionsnummer kommt aus `website/package.json`.

## Lizenz

Copyright © 2026 Timo Unger

ABCScore steht unter der GNU General Public License, Version 3 (GPL-3.0) - siehe [LICENSE](LICENSE).
