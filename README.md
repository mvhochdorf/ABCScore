# ABCScore

Ein Musikplayer für Noten in [ABC-Notation](https://abcnotation.com/): zeigt
die Noten an und spielt sie im Browser ab.

- Abspielen, Pause, Stopp, Springen im Stück
- Tempo, Instrument und einzelne Stimmen ein-/ausschalten
- Die gerade klingenden Noten werden im Notenbild markiert
- Alle Stücke aus dem Ordner `tunes/` als durchsuchbare Liste
- Eigene `.abc`-Dateien öffnen (bleiben im Browser, nichts wird hochgeladen)

## Stücke ablegen

`.abc`-Dateien in den Ordner `tunes/` legen (Unterordner sind erlaubt, eine
Datei darf mehrere Stücke enthalten). Die Liste entsteht beim Bauen der Seite:
nach dem Push auf `main` sind neue Stücke online, lokal genügt ein Neuladen.

Unter `/wbs` gibt es dazu den Weihnachtsbläser-Simulator: die
Stücke, gespielt von einer Bläsergruppe, deren Tempo, Blasdruck, Übung,
Glühwein-Pegel und Wetter sich einstellen lassen.

Geplant: Noten bearbeiten.

## Entwickeln

Voraussetzung: Node.js 20 oder neuer.

```sh
cd website
npm install
npm run dev      # http://localhost:3010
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
