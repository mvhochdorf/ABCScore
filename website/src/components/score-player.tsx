/**
 * The editor screen: the menu bar, the user's folder of tunes or the
 * examples at the left, the open files as tabs, and everything that reads
 * and writes files.
 *
 * @module
 */
"use client";

import type {
  ChangeEvent,
  CSSProperties,
  DragEvent,
  PointerEvent,
  ReactElement,
} from "react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { AboutDialog } from "@/components/about-dialog";
import { ExportDialog } from "@/components/export-dialog";
import type { Question } from "@/components/ask-dialog";
import { AskDialog } from "@/components/ask-dialog";
import { FilePath } from "@/components/file-path";
import {
  APP_DOWNLOAD_URL,
  APP_ISSUES_URL,
  APP_NAME,
  IS_DESKTOP,
} from "@/lib/app-info";
import { openLink } from "@/lib/open-link";
import { TUNING_LABELS } from "@/lib/notation-labels";
import {
  readPreferences,
  serverPreferences,
  subscribePreferences,
  updatePreferences,
} from "@/lib/preferences";
import type { Tuning } from "@/lib/transposition";
import {
  soundShift,
  toSounding,
  toWritten,
  transposed,
  TUNINGS,
} from "@/lib/transposition";
import {
  DownloadIcon,
  FileIcon,
  FolderIcon,
  NewFileIcon,
  RedoIcon,
  SaveIcon,
  CheckIcon,
  TrashIcon,
  UndoIcon,
} from "@/components/icons";
import type { Menu, MenuItem } from "@/components/menu-bar";
import { MENU_LINE, MenuBar } from "@/components/menu-bar";
import { SettingsDialog } from "@/components/settings-dialog";
import { ShortcutsDialog } from "@/components/shortcuts-dialog";
import { TabBar } from "@/components/tab-bar";
import type { FolderPlace } from "@/components/tune-library";
import { TuneLibrary } from "@/components/tune-library";
import type { History, TuneViewHandle } from "@/components/tune-view";
import { NO_HISTORY, TuneView } from "@/components/tune-view";
import { parseAbcHeader } from "@/lib/abc-header";
import {
  readStorage,
  readStoredList,
  writeStorage,
} from "@/lib/browser-storage";
import { readField } from "@/lib/editor/abc-fields";
import type { Command } from "@/lib/editor/score-commands";
import type { MessageKey, Translate } from "@/lib/i18n/messages";
import { useTranslation } from "@/lib/i18n/use-translation";
import { printFiles } from "@/lib/print-parts";
import { importMusicXml, MUSICXML_ENDINGS } from "@/lib/musicxml/import";
import { savePdfs } from "@/lib/pdf-sheet";
import type { DroppedFile, SingleFileHandle } from "@/lib/single-file";
import {
  pathInFolder,
  pickSingleFile,
  sameFile,
  supportsFilePicker,
  takeDroppedFiles,
  writeSingleFile,
} from "@/lib/single-file";
import type { GitMark, GitState } from "@/lib/git-status";
import { readGitState, sameGitState } from "@/lib/git-status";
import type { FolderContent, FolderHandle } from "@/lib/tune-folder";
import {
  createFolder,
  hasAccess,
  pickFolder,
  readFolder,
  recallFolders,
  rememberFolders,
  removeFolderFile,
  sameFolder,
  supportsFolders,
  writeFolderFile,
} from "@/lib/tune-folder";
import type { Tune } from "@/lib/tune-library";
import { ABC_EXTENSION, fileNameFor, newTuneAbc } from "@/lib/tune-library";

/** Where an open file comes from. */
type Origin = "example" | "folder" | "file";

/** A file that is open in a tab. */
type Tab = {
  /** Stays the same as long as the tab shows the same file. */
  id: string;
  /** Counts how often the file was read anew - each time a fresh view. */
  revision: number;
  origin: Origin;
  /** Id of the open folder the file lies in, null for any other file. */
  rootId: string | null;
  /** Id in the list it was picked from, null for a single file. */
  libraryId: string | null;
  /**
   * The file on the computer that saving writes back to - only for a
   * single file dropped into the program, and only where the browser
   * allows it.
   */
  handle: SingleFileHandle | null;
  fileName: string;
  /** What the tempo of the tune is remembered under. */
  storageKey: string;
  /** The ABC text as it is being edited. */
  draft: string;
  /** The ABC text as it was opened or last saved. */
  saved: string;
  /** The ABC text as the folder last had it - only for its files. */
  disk: string;
  /** What can be undone and redone. */
  history: History;
  /** The key of a remark about the state of the file, empty for none. */
  notice: MessageKey | "";
  /**
   * Only a look, as in other editors: the next file opened from the list
   * takes the place of this tab - until it is edited or double clicked.
   */
  preview: boolean;
};

/** A folder that is open, with what was read of it last. */
/** A question that waits for its answer. */
type Asked = Question & {
  /** Tells one question from the next. */
  id: number;
  resolve: (answer: string | null) => void;
};

type Root = FolderContent & {
  /** Tells the open folders apart. */
  id: string;
  /** What git says about the folder - null if it is no repository. */
  git: GitState | null;
  handle: FolderHandle;
};

type ScorePlayerProps = {
  /** The tunes that come with the page, in the order to list them. */
  tunes: Tune[];
};

/** How often the folder is looked at for changes, in milliseconds. */
const FOLDER_POLL = 2000;

/** The ending of a file name, which the name of a PDF does not take over. */
const FILE_ENDING = /\.[^.]+$/;

/** The folders in front of a file name. */
const FILE_FOLDERS = /^.*[\\/]/;

/** The width of the file list, in pixels: to start with and its limits. */
const EXPLORER_WIDTH = { initial: 260, least: 140, most: 720 };
/** What the browser remembers the width of the file list under. */
const WIDTH_KEY = "abcscore.explorer-width";
/** What the browser remembers the open tabs and the shown one under. */
const TABS_KEY = "abcscore.tabs";
const ACTIVE_KEY = "abcscore.active-tab";
const PREVIEW_KEY = "abcscore.preview-tab";
/** Name of the CSS variable that carries the width of the file list. */
const WIDTH_VARIABLE = "--explorer-width";

/** The characters Windows does not allow in the name of a file or folder. */
const FORBIDDEN_IN_NAMES = /[\\/:*?"<>|]/;

/** For the time between two automatic savings. */
const MILLISECONDS_PER_MINUTE = 60_000;
/** The key that fills the screen with the program. */
const FULL_SCREEN_KEY = "F11";
/** The keys of what is told when something went wrong. */
const FOLDER_ERROR: MessageKey = "shell.error.folder";
const NO_TUNE_DROPPED: MessageKey = "shell.error.noTuneDropped";
const FILE_ERROR: MessageKey = "shell.error.fileNotSaved";
/** The marks of a folder that is no repository. */
const NO_MARKS: Record<string, GitMark> = {};

/** What is remembered under whether the file list is folded up. */
const EXPLORER_KEY = "abcscore.explorer-hidden";

/** What is remembered under whether the bar of note signs is hidden. */
const TOOLBAR_KEY = "abcscore.toolbar-hidden";

/** Staff steps in an octave. */
const OCTAVE = 7;

/** What the entries of the menus do to the selected note, by their id. */
const EDIT_COMMANDS: Record<string, Command | undefined> = {
  delete: { kind: "delete" },
  rest: { kind: "rest" },
  bar: { kind: "bar" },
  measure: { kind: "measure" },
  up: { kind: "pitch", steps: 1 },
  down: { kind: "pitch", steps: -1 },
  octaveUp: { kind: "pitch", steps: OCTAVE },
  octaveDown: { kind: "pitch", steps: -OCTAVE },
  sharp: { kind: "accidental", accidental: "^" },
  flat: { kind: "accidental", accidental: "_" },
  natural: { kind: "accidental", accidental: "=" },
  dot: { kind: "dot" },
  tie: { kind: "tie" },
  beam: { kind: "beam" },
};

/** What separates the folders in the path of a file. */
const PATH_SEPARATOR = "/";

/** How the ids of the menu entries start that transpose the tune. */
const TRANSPOSE_ID = "transpose:";

/** The most semitones a tune is transposed by at once: an octave. */
const MOST_SEMITONES = 12;

/** By how many semitones a tune can be transposed, up as well as down. */
const TRANSPOSE_STEPS = Array.from(
  { length: MOST_SEMITONES },
  (_step, index) => index + 1,
);

/** How the ids of the menu entries start that choose a tuning. */
const TUNING_ID = "tuning:";

/** The texts that were moved into a tuning or back, by what was asked. */
const MOVED_TEXTS = new Map<string, string>();

/** How many moved texts are remembered before all are forgotten. */
const MOVED_LIMIT = 600;

/** Key of what the examples are called where a folder name would stand. */
const EXAMPLES_NAME: MessageKey = "shell.filePath.examples";

/** Key of what stands there for a single file that saving writes back to. */
const SINGLE_NAME: MessageKey = "shell.filePath.singleFile";

/** Key of what stands there for a file without a place to save it to. */
const UNPLACED_NAME: MessageKey = "shell.filePath.unplaced";

/** Key of the remark on a file that was changed behind the program's back. */
const CHANGED_OUTSIDE: MessageKey = "shell.filePath.changedOutside";

/** The whole editor: menu bar, file list, tabs and the open file. */
export function ScorePlayer({ tunes }: ScorePlayerProps): ReactElement {
  const t = useTranslation();
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [roots, setRoots] = useState<Root[]>([]);
  /** The folders of the last visit that need a click to open again. */
  const [remembered, setRemembered] = useState<FolderHandle[]>([]);
  /** The key of something that went wrong, empty for nothing. */
  const [message, setMessage] = useState<MessageKey | "">("");
  /** The width of the file list as it was dragged in this visit. */
  const [dragged, setDragged] = useState<number | null>(null);
  const storedWidth = useSyncExternalStore(
    subscribeToNothing,
    readStoredWidth,
    () => EXPLORER_WIDTH.initial,
  );
  const width = dragged ?? storedWidth;
  const canOpenFolders = useSyncExternalStore(
    subscribeToNothing,
    supportsFolders,
    () => false,
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  /** The editor of the shown file, for the menus. */
  const viewRef = useRef<TuneViewHandle>(null);
  const shortcutsRef = useRef<HTMLDialogElement>(null);
  const { autoSave, autoSaveMinutes, viewTuning } = useSyncExternalStore(
    subscribePreferences,
    readPreferences,
    serverPreferences,
  );
  /** What the timer of the automatic saving calls. */
  const autoSaver = useRef<() => void>(() => undefined);
  /** Whether the window with the settings is shown. */
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** Whether the window about the program is shown. */
  const [aboutOpen, setAboutOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  /** What the program is asking the user right now, if anything. */
  const [asked, setAsked] = useState<Asked | null>(null);
  /** Whether the shown file has a note, rest or bar line selected. */
  const [noteSelected, setNoteSelected] = useState(false);
  /** Whether the file list is folded up, as chosen in this visit. */
  const [explorerToggled, setExplorerToggled] = useState<boolean | null>(null);
  const explorerStored = useSyncExternalStore(
    subscribeToNothing,
    readExplorerHidden,
    () => false,
  );
  const explorerHidden = explorerToggled ?? explorerStored;
  /** Whether the bar of note signs is hidden, as chosen in this visit. */
  const [toolbarToggled, setToolbarToggled] = useState<boolean | null>(null);
  const toolbarStored = useSyncExternalStore(
    subscribeToNothing,
    readToolbarHidden,
    () => false,
  );
  const toolbarHidden = toolbarToggled ?? toolbarStored;
  /** The place beside the tabs where the shown file puts its playback. */
  const [transportSlot, setTransportSlot] = useState<HTMLElement | null>(null);
  const opened = useRef(0);
  /** Whether files from the computer are being dragged over the page. */
  const [fileOver, setFileOver] = useState(false);
  /** The latest state, for what runs outside of a render. */
  const latest = useRef({ tabs, roots });
  const reading = useRef(false);
  /** Whether the tabs of the last visit were looked up yet. */
  const [restored, setRestored] = useState(false);

  const openFolders = useMemo(
    () =>
      roots.map((root) => ({
        id: root.id,
        name: root.handle.name,
        tunes: tunesOfRoot(root),
        folders: root.folders,
        branch: root.git?.branch ?? "",
        marks: root.git?.marks ?? NO_MARKS,
      })),
    [roots],
  );
  const active = tabs.find((tab) => tab.id === activeId) ?? null;
  // The file holds the notes as they sound; the editor shows them the
  // way an instrument of the chosen tuning reads them.
  const shownHistory = useMemo(
    () => movedHistory(active?.history ?? NO_HISTORY, viewTuning, true),
    [active?.history, viewTuning],
  );
  const anyDirty = tabs.some(isDirty);
  const hasFolders = roots.length > 0;
  const listed: Origin = hasFolders ? "folder" : "example";

  useEffect(() => {
    latest.current = { tabs, roots };
  });

  useEffect(() => {
    // Not before the tabs of the last visit are back, or they were lost.
    if (restored) {
      // Tabs of folders that still wait to be opened again are kept.
      const waiting = readStoredList(TABS_KEY).filter((id) =>
        remembered.some((handle) => id.startsWith(`folder:${handle.name}`)),
      );
      const open = tabs
        .filter((tab) => tab.origin !== "file")
        .map((tab) => tab.id);
      writeStorage(TABS_KEY, JSON.stringify([...open, ...waiting]));
      writeStorage(PREVIEW_KEY, tabs.find((tab) => tab.preview)?.id ?? "");
      if (activeId !== null) {
        writeStorage(ACTIVE_KEY, activeId);
      }
    }
  }, [restored, tabs, activeId, remembered]);

  useEffect(() => {
    function takeFullScreenKey(event: KeyboardEvent): void {
      if (event.key === FULL_SCREEN_KEY) {
        // Otherwise the browser fills the screen its own way.
        event.preventDefault();
        if (!event.repeat) {
          toggleFullScreen();
        }
      }
    }
    window.addEventListener("keydown", takeFullScreenKey, { capture: true });
    return () =>
      window.removeEventListener("keydown", takeFullScreenKey, {
        capture: true,
      });
  }, []);

  useEffect(() => {
    function warn(event: BeforeUnloadEvent): void {
      event.preventDefault();
    }
    if (anyDirty) {
      window.addEventListener("beforeunload", warn);
    }
    return () => window.removeEventListener("beforeunload", warn);
  }, [anyDirty]);

  /** Sets the tabs - at once also for what runs before the next render. */
  function putTabs(next: Tab[]): void {
    latest.current = { ...latest.current, tabs: next };
    setTabs(next);
  }

  /** Sets the open folders, and remembers them for the next visit. */
  function putRoots(next: Root[]): void {
    latest.current = { ...latest.current, roots: next };
    setRoots(next);
  }

  /** Changes one tab and leaves the others as they are. */
  function changeTab(id: string, change: Partial<Tab>): void {
    putTabs(
      latest.current.tabs.map((tab) =>
        tab.id === id ? { ...tab, ...change } : tab,
      ),
    );
  }

  /** Whether tabs may be closed - asks if one of them has changes. */
  /**
   * Asks the user something in a window of the program.
   *
   * @returns the typed text (empty without a field) for yes, null for no
   */
  function ask(question: Question): Promise<string | null> {
    return new Promise((resolve) => {
      opened.current++;
      setAsked({ ...question, id: opened.current, resolve });
    });
  }

  function answer(reply: string | null): void {
    asked?.resolve(reply);
    setAsked(null);
  }

  async function mayDiscard(closing: readonly Tab[]): Promise<boolean> {
    return (
      !closing.some(isDirty) ||
      (await ask({
        title: t("shell.ask.discard.title"),
        text: t("shell.ask.discard.text"),
        confirmLabel: t("shell.ask.discard.confirm"),
        canCancel: true,
      })) !== null
    );
  }

  /**
   * Shows a file in its tab, opening one if there is none yet.
   *
   * @param tab - the tab for the file
   * @param replacing - id of a tab the file takes the place of, if any
   */
  function openTab(tab: Tab, replacing: string | null = null): void {
    const current = latest.current.tabs;
    const known = current.some((other) => other.id === tab.id);
    let next = current;
    if (replacing !== null) {
      next = current.map((other) => (other.id === replacing ? tab : other));
    } else if (!known) {
      next = [...current, tab];
    }
    putTabs(next);
    setActiveId(tab.id);
    setMessage("");
  }

  /**
   * Shows a file picked in the list - in a tab that is only a look, which
   * the next picked file takes over, unless the file has a tab already.
   */
  function look(tune: Tune): void {
    const tab = tabFor(tune, listed, rootIdOf(roots, tune));
    const current = latest.current.tabs;
    const known = current.some((other) => other.id === tab.id);
    const passing = current.find((other) => other.preview && !isDirty(other));
    openTab({ ...tab, preview: true }, known ? null : (passing?.id ?? null));
  }

  /** Makes a tab stay. */
  function pin(id: string): void {
    changeTab(id, { preview: false });
  }

  /** Opens the tabs of the last visit again, as far as their files exist. */
  function restoreTabs(): void {
    const current = latest.current.tabs;
    const passing = readStorage(PREVIEW_KEY);
    const found = readStoredList(TABS_KEY)
      .filter((id) => !current.some((tab) => tab.id === id))
      .flatMap((id) => storedTab(id))
      .map((tab) => ({ ...tab, preview: tab.id === passing }));
    if (found.length > 0) {
      const next = [...current, ...found];
      const wanted = readStorage(ACTIVE_KEY);
      putTabs(next);
      setActiveId((id) =>
        next.some((tab) => tab.id === wanted) ? wanted : (id ?? next[0].id),
      );
    }
  }

  /** The tab a remembered id stands for - none if its file is not there. */
  function storedTab(id: string): Tab[] {
    const example = tunes.find((tune) => tabId("example", tune.id) === id);
    const root = latest.current.roots.find((other) =>
      id.startsWith(tabId("folder", `${other.id}:`)),
    );
    const file = root
      ? tunesOfRoot(root).find((tune) => tabId("folder", tune.id) === id)
      : undefined;
    let tab: Tab[] = [];
    if (example) {
      tab = [tabFor(example, "example", null)];
    } else if (root && file) {
      tab = [tabFor(file, "folder", root.id)];
    }
    return tab;
  }

  /** Takes tabs away and shows one of those that are left. */
  function dropTabs(gone: (tab: Tab) => boolean): void {
    const current = latest.current.tabs;
    const kept = current.filter((tab) => !gone(tab));
    if (kept.length !== current.length) {
      putTabs(kept);
      setActiveId((id) =>
        kept.some((tab) => tab.id === id) ? id : (kept.at(-1)?.id ?? null),
      );
    }
  }

  /** Closes several tabs - after one question, if any has changes. */
  async function closeTabs(ids: string[]): Promise<void> {
    const closing = latest.current.tabs.filter((tab) => ids.includes(tab.id));
    if (closing.length > 0 && (await mayDiscard(closing))) {
      dropTabs((tab) => ids.includes(tab.id));
    }
  }

  async function closeTab(id: string): Promise<void> {
    const tab = latest.current.tabs.find((other) => other.id === id);
    if (tab && (await mayDiscard([tab]))) {
      dropTabs((other) => other.id === id);
    }
  }

  function openFile(event: ChangeEvent<HTMLInputElement>): void {
    const picked = event.target.files?.[0];
    if (picked) {
      void openSingle({ file: picked, handle: null });
    }
    // Lets the same file be picked again, e.g. after it was changed on disk.
    event.target.value = "";
  }

  /**
   * Opens a file of the computer on its own, in a tab of its own - or
   * shows its tab, if the same file is open already.
   */
  async function openSingle(
    { file, handle }: DroppedFile,
    unsaved = false,
  ): Promise<void> {
    let open: Tab | undefined;
    if (handle) {
      for (const tab of latest.current.tabs) {
        if (!open && tab.handle && (await sameFile(tab.handle, handle))) {
          open = tab;
        }
      }
    }
    const inFolder = handle ? await folderTab(handle) : null;
    if (open) {
      setActiveId(open.id);
    } else if (inFolder) {
      // A file of an open folder is that file - with its whole path.
      openTab(inFolder);
    } else {
      const abc = (await file.text()).replaceAll("\r\n", "\n");
      opened.current++;
      openTab({
        id: `file#${opened.current}`,
        revision: 0,
        origin: "file",
        rootId: null,
        libraryId: null,
        handle,
        fileName: file.name,
        storageKey: `file:${file.name}`,
        draft: abc,
        // What was imported lies nowhere yet: it counts as changed.
        saved: unsaved ? "" : abc,
        disk: abc,
        history: NO_HISTORY,
        notice: "",
        preview: false,
      });
    }
  }

  /** A MusicXML file was chosen: it opens as a new tune in ABC. */
  async function importFile(
    event: ChangeEvent<HTMLInputElement>,
  ): Promise<void> {
    const [file] = event.target.files ?? [];
    // The same file can be chosen again later.
    event.target.value = "";
    if (file) {
      const abc = importMusicXml(
        new Uint8Array(await file.arrayBuffer()),
        file.name,
      );
      if (abc === null) {
        await ask({
          title: t("shell.import.failed.title"),
          text: t("shell.import.failed.text"),
          confirmLabel: t("common.ok"),
          canCancel: false,
        });
      } else {
        const name = `${pdfName(file.name)}${ABC_EXTENSION}`;
        await openSingle({ file: new File([abc], name), handle: null }, true);
      }
    }
  }

  /** The tab of a file as part of an open folder - null if it lies elsewhere. */
  async function folderTab(handle: SingleFileHandle): Promise<Tab | null> {
    let tab: Tab | null = null;
    for (const root of latest.current.roots) {
      const path = tab ? null : await pathInFolder(root.handle, handle);
      const tune = tunesOfRoot(root).find((other) => other.fileName === path);
      if (tune) {
        tab = tabFor(tune, "folder", root.id);
      }
    }
    return tab;
  }

  /** Opening a file: with the way back to the file, where the browser can. */
  async function pickFile(): Promise<void> {
    if (supportsFilePicker()) {
      const picked = await pickSingleFile(t("library.picker.abcFiles"));
      if (picked) {
        await openSingle(picked);
      }
    } else {
      inputRef.current?.click();
    }
  }

  /** Files from the computer are dragged over the page. */
  function dragOver(event: DragEvent): void {
    if (event.dataTransfer.types.includes("Files")) {
      // Without this the browser would open the file itself.
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      setFileOver(true);
    }
  }

  /** The dragged files left the page without being dropped. */
  function dragLeave(event: DragEvent): void {
    if (event.relatedTarget === null) {
      setFileOver(false);
    }
  }

  /** Files were dropped: each tune opens on its own, as in other editors. */
  function drop(event: DragEvent): void {
    if (event.dataTransfer.types.includes("Files")) {
      event.preventDefault();
      setFileOver(false);
      // Taken right away - the browser empties the drop after the event.
      void takeDroppedFiles(event.dataTransfer.items).then(
        async ({ files, skipped }) => {
          for (const file of files) {
            await openSingle(file);
          }
          if (skipped > 0) {
            setMessage(NO_TUNE_DROPPED);
          }
        },
      );
    }
  }

  /** Adds a folder to the open ones - unless it is open already. */
  async function addFolder(handle: FolderHandle): Promise<void> {
    try {
      const content = await readFolder(handle);
      const git = await readGitState(handle, content.files, null);
      const current = latest.current.roots;
      const twins = await Promise.all(
        current.map((root) => sameFolder(root.handle, handle)),
      );
      if (!twins.includes(true)) {
        // The name is the id, so what is remembered fits the next visit.
        const taken = current.map((root) => root.id);
        let id = handle.name;
        for (let number = 2; taken.includes(id); number++) {
          id = `${handle.name}#${number}`;
        }
        const next = [...current, { id, handle, git, ...content }];
        putRoots(next);
        void rememberFolders(next.map((root) => root.handle));
      }
      setMessage("");
    } catch {
      setMessage(FOLDER_ERROR);
    }
  }

  async function chooseFolder(): Promise<void> {
    const handle = await pickFolder();
    if (handle) {
      await addFolder(handle);
    }
  }

  /** Opens the folders of the last visit - the browser asks for each. */
  async function reopenFolders(): Promise<void> {
    const waiting: FolderHandle[] = [];
    for (const handle of remembered) {
      if (await hasAccess(handle, true)) {
        await addFolder(handle);
      } else {
        waiting.push(handle);
      }
    }
    setRemembered(waiting);
    restoreTabs();
  }

  /** Takes folders out of the list - asks if their files have changes. */
  async function closeFolders(closing: (root: Root) => boolean): Promise<void> {
    const ids = roots.filter(closing).map((root) => root.id);
    const inside = (tab: Tab): boolean =>
      tab.rootId !== null && ids.includes(tab.rootId);
    if (await mayDiscard(tabs.filter(inside))) {
      dropTabs(inside);
      const next = roots.filter((root) => !ids.includes(root.id));
      putRoots(next);
      void rememberFolders(next.map((root) => root.handle));
    }
  }

  /** Reads the open folders again and takes over what changed in them. */
  async function refresh(): Promise<void> {
    if (!reading.current) {
      reading.current = true;
      try {
        const before = latest.current.roots;
        const read = await Promise.all(
          before.map(async (root) => {
            const content = await readFolder(root.handle, root.files);
            const git = await readGitState(
              root.handle,
              content.files,
              root.git,
            );
            return sameContent(root, content) && sameGitState(root.git, git)
              ? root
              : { ...root, ...content, git };
          }),
        );
        // A folder that was closed in the meantime stays closed.
        const next = latest.current.roots.map(
          (root) => read.find((other) => other.id === root.id) ?? root,
        );
        if (next.some((root, index) => root !== latest.current.roots[index])) {
          putRoots(next);
          follow(next);
        }
      } catch {
        setMessage(FOLDER_ERROR);
      }
      reading.current = false;
    }
  }

  /** The folders changed: the open files follow, unless they have changes. */
  function follow(found: readonly Root[]): void {
    const current = latest.current.tabs;
    const next = current.flatMap((tab) => {
      const root = found.find((other) => other.id === tab.rootId);
      const tune = root
        ? tunesOfRoot(root).find((other) => other.id === tab.libraryId)
        : undefined;
      return followed(tab, tune);
    });
    const same =
      next.length === current.length &&
      next.every((tab, index) => tab === current[index]);
    if (!same) {
      putTabs(next);
      setActiveId((id) =>
        next.some((tab) => tab.id === id) ? id : (next.at(-1)?.id ?? null),
      );
    }
  }

  /** Does something to an open folder and reads the folders again. */
  async function change(
    rootId: string,
    action: (handle: FolderHandle) => Promise<void>,
  ): Promise<boolean> {
    const root = roots.find((other) => other.id === rootId);
    let done = false;
    if (root) {
      try {
        await action(root.handle);
        done = true;
      } catch {
        setMessage(FOLDER_ERROR);
      }
      await refresh();
    }
    return done;
  }

  async function save(tab: Tab): Promise<void> {
    if (tab.handle) {
      await saveSingle(tab, tab.handle);
    } else if (tab.origin === "folder" && tab.rootId !== null) {
      // Set before writing, so the folder's echo is not taken for a change.
      changeTab(tab.id, { saved: tab.draft, disk: tab.draft, notice: "" });
      await change(tab.rootId, (handle) =>
        writeFolderFile(handle, tab.fileName, tab.draft),
      );
    } else if (hasFolders) {
      await saveIntoFolder(
        tab.draft,
        { rootId: roots[0].id, path: "" },
        tab.id,
      );
    } else {
      download(tab.fileName, tab.draft);
      changeTab(tab.id, { saved: tab.draft });
    }
  }

  /** Writes a single file back to where it was dropped from. */
  async function saveSingle(tab: Tab, handle: SingleFileHandle): Promise<void> {
    try {
      if (await writeSingleFile(handle, tab.draft)) {
        changeTab(tab.id, { saved: tab.draft, disk: tab.draft });
      }
    } catch {
      setMessage(FILE_ERROR);
    }
  }

  /**
   * Stores a tune as a new file of a folder and opens that.
   *
   * @param abc - the ABC text of the tune
   * @param place - the folder to put it in
   * @param replacing - id of the tab the new file takes the place of
   */
  async function saveIntoFolder(
    abc: string,
    place: FolderPlace,
    replacing: string | null,
  ): Promise<void> {
    const root = roots.find((other) => other.id === place.rootId);
    const name = fileNameFor(
      readField(abc, "T").trim(),
      (root?.files ?? [])
        .filter((file) => file.path.startsWith(place.path))
        .map((file) => file.path.slice(place.path.length)),
    );
    const path = `${place.path}${name}`;
    const text = `${abc.trimEnd()}\n`;
    const written = await change(place.rootId, (handle) =>
      writeFolderFile(handle, path, text),
    );
    if (written) {
      openTab(
        tabFor(fileTune(place.rootId, path, text), "folder", place.rootId),
        replacing,
      );
    }
  }

  /** A new tune in a folder. */
  async function createFile(place: FolderPlace): Promise<void> {
    const title = await ask({
      title: t("shell.ask.newTune.title"),
      input: {
        label: t("shell.ask.newTune.label"),
        value: t("shell.ask.newTune.value"),
      },
      confirmLabel: t("shell.ask.newTune.confirm"),
      canCancel: true,
    });
    if (title?.trim()) {
      await saveIntoFolder(newTuneAbc(title), place, null);
    }
  }

  /** The menus of the program, as they stand for the shown file. */
  function menus(): Menu[] {
    const none = active === null;
    const edit = (id: string, label: string, shortcut: string): MenuItem => ({
      id,
      label,
      shortcut,
      // These act on the selected element: without one there is nothing to do.
      disabled: none || !noteSelected,
    });
    return [
      {
        label: t("shell.menu.file"),
        items: [
          {
            id: "new",
            label: t("shell.menu.file.new"),
            disabled: !hasFolders,
            icon: <NewFileIcon />,
          },
          {
            id: "folder",
            label: t("shell.menu.file.openFolder"),
            disabled: !canOpenFolders,
            icon: <FolderIcon />,
          },
          {
            id: "file",
            label: t("shell.menu.file.openFile"),
            icon: <FileIcon />,
          },
          { id: "close", label: t("shell.menu.file.close"), disabled: none },
          MENU_LINE,
          {
            id: "save",
            label: t(
              active ? saveLabel(active, hasFolders) : "shell.menu.file.save",
            ),
            shortcut: t("shell.shortcut.save"),
            disabled: none || !isDirty(active),
            icon: <SaveIcon />,
          },
          {
            id: "download",
            label: t("shell.menu.file.download"),
            disabled: none,
            icon: <DownloadIcon />,
          },
          {
            id: "importMusicXml",
            label: t("shell.menu.file.importMusicXml"),
          },
          {
            id: "exportPdf",
            label: t("shell.menu.file.exportPdf"),
            disabled: none,
          },
          MENU_LINE,
          {
            id: "closeFolders",
            label: t("shell.menu.file.closeFolders"),
            disabled: !hasFolders,
          },
        ],
      },
      {
        label: t("shell.menu.edit"),
        items: [
          {
            id: "undo",
            label: t("shell.menu.edit.undo"),
            shortcut: t("shell.shortcut.undo"),
            disabled: none || active.history.past.length === 0,
            icon: <UndoIcon />,
          },
          {
            id: "redo",
            label: t("shell.menu.edit.redo"),
            shortcut: t("shell.shortcut.redo"),
            disabled: none || active.history.future.length === 0,
            icon: <RedoIcon />,
          },
          MENU_LINE,
          {
            ...edit(
              "delete",
              t("shell.menu.edit.delete"),
              t("shell.shortcut.delete"),
            ),
            icon: <TrashIcon />,
          },
          MENU_LINE,
          {
            id: "transpose",
            label: t("shell.menu.edit.transpose"),
            disabled: none,
            items: TRANSPOSE_STEPS.flatMap((count) => [
              {
                id: `${TRANSPOSE_ID}${count}`,
                label:
                  count === 1
                    ? t("shell.menu.edit.transpose.upOne")
                    : t("shell.menu.edit.transpose.up", { count }),
              },
              {
                id: `${TRANSPOSE_ID}${-count}`,
                label:
                  count === 1
                    ? t("shell.menu.edit.transpose.downOne")
                    : t("shell.menu.edit.transpose.down", { count }),
              },
            ]),
          },
          MENU_LINE,
          { id: "settings", label: t("shell.menu.edit.settings") },
        ],
      },
      {
        label: t("shell.menu.view"),
        items: [
          {
            id: "fullScreen",
            label: t("shell.menu.view.fullScreen"),
            shortcut: t("shell.shortcut.fullScreen"),
          },
          MENU_LINE,
          ...TUNINGS.map((tuning) => ({
            id: TUNING_ID + tuning,
            label: t("shell.menu.view.tuning", {
              tuning: t(TUNING_LABELS[tuning]),
            }),
            icon: tuning === viewTuning ? <CheckIcon /> : undefined,
          })),
          MENU_LINE,
          { id: "layout", label: t("shell.menu.view.resetLayout") },
        ],
      },
      {
        label: t("shell.menu.add"),
        items: [
          edit("rest", t("shell.menu.add.rest"), "0"),
          edit("bar", t("shell.menu.add.bar"), "|"),
          edit("measure", t("shell.menu.add.measure"), "M"),
          MENU_LINE,
          { id: "voice", label: t("shell.menu.add.voice"), disabled: none },
        ],
      },
      {
        label: t("shell.menu.tools"),
        items: [
          edit("up", t("shell.menu.tools.up"), t("shell.shortcut.up")),
          edit("down", t("shell.menu.tools.down"), t("shell.shortcut.down")),
          edit(
            "octaveUp",
            t("shell.menu.tools.octaveUp"),
            t("shell.shortcut.octaveUp"),
          ),
          edit(
            "octaveDown",
            t("shell.menu.tools.octaveDown"),
            t("shell.shortcut.octaveDown"),
          ),
          MENU_LINE,
          edit("sharp", t("shell.menu.tools.sharp"), "#"),
          edit("flat", t("shell.menu.tools.flat"), "-"),
          edit("natural", t("shell.menu.tools.natural"), "N"),
          MENU_LINE,
          edit("dot", t("shell.menu.tools.dot"), "."),
          edit("tie", t("shell.menu.tools.tie"), "T"),
          edit("beam", t("shell.menu.tools.beam"), "J"),
        ],
      },
      {
        label: t("shell.menu.help"),
        items: [
          { id: "shortcuts", label: t("shell.menu.help.shortcuts") },
          MENU_LINE,
          // The Windows program is the download already.
          ...(IS_DESKTOP
            ? []
            : [
                {
                  id: "downloadProgram",
                  label: t("shell.menu.help.download"),
                },
              ]),
          { id: "report", label: t("shell.menu.help.report") },
          MENU_LINE,
          {
            id: "about",
            label: t("shell.menu.help.about", { name: APP_NAME }),
          },
        ],
      },
    ];
  }

  /** The user chose an entry of a menu. */
  function select(id: string): void {
    const view = viewRef.current;
    const actions: Record<string, () => void> = {
      new: createBeside,
      folder: () => void chooseFolder(),
      file: () => void pickFile(),
      close: () => (active ? closeTab(active.id) : undefined),
      save: saveActive,
      download: () =>
        active ? download(active.fileName, active.draft) : undefined,
      closeFolders: () => closeFolders(() => true),
      undo: () => view?.undo(),
      redo: () => view?.redo(),
      fullScreen: toggleFullScreen,
      layout: resetLayout,
      voice: () => view?.addVoice(),
      shortcuts: () => shortcutsRef.current?.showModal(),
      importMusicXml: () => importRef.current?.click(),
      exportPdf: () => setExportOpen(active !== null),
      about: () => setAboutOpen(true),
      downloadProgram: () => void openLink(APP_DOWNLOAD_URL),
      report: () => void openLink(APP_ISSUES_URL),
      settings: () => setSettingsOpen(true),
      ...Object.fromEntries(
        TUNINGS.map((tuning) => [
          TUNING_ID + tuning,
          () => updatePreferences({ viewTuning: tuning }),
        ]),
      ),
    };
    const command = EDIT_COMMANDS[id];
    if (id.startsWith(TRANSPOSE_ID)) {
      const semitones = Number(id.slice(TRANSPOSE_ID.length));
      view?.rewrite((abc) => transposed(abc, semitones));
    } else if (command) {
      view?.run(command);
    } else {
      actions[id]?.();
    }
  }

  /** Folds the file list up or open and remembers that. */
  function hideExplorer(hidden: boolean): void {
    setExplorerToggled(hidden);
    writeStorage(EXPLORER_KEY, String(hidden));
  }

  /** Hides or shows the bar of note signs and remembers that. */
  function hideToolbar(hidden: boolean): void {
    setToolbarToggled(hidden);
    writeStorage(TOOLBAR_KEY, String(hidden));
  }

  /** Back to the widths the program starts with, the file list shown. */
  function resetLayout(): void {
    resetWidth();
    hideExplorer(false);
    hideToolbar(false);
    viewRef.current?.resetLayout();
  }

  /**
   * Saving by itself: every changed file that has a place to go to.
   *
   * @remarks
   * Files without a place stay as they are - saving them would ask for
   * one or download them.
   */
  function saveChanged(): void {
    for (const tab of tabs.filter(isDirty)) {
      if (tab.handle || (tab.origin === "folder" && tab.rootId !== null)) {
        void save(tab);
      }
    }
  }

  /** Saving from the menu: the file that is shown. */
  function saveActive(): void {
    if (active) {
      void save(active);
    }
  }

  /** A new tune from the menu: next to the open file, as explorers do it. */
  function createBeside(): void {
    const rootId = active?.rootId ?? roots[0]?.id;
    const beside = active?.rootId ? active.fileName : "";
    if (rootId) {
      void createFile({
        rootId,
        path: beside.slice(0, beside.lastIndexOf("/") + 1),
      });
    }
  }

  async function createSubFolder(place: FolderPlace): Promise<void> {
    const name =
      (
        await ask({
          title: t("shell.ask.newFolder.title"),
          input: { label: t("shell.ask.newFolder.label"), value: "" },
          confirmLabel: t("shell.ask.newFolder.confirm"),
          canCancel: true,
        })
      )?.trim() ?? "";
    if (name !== "" && !FORBIDDEN_IN_NAMES.test(name)) {
      await change(place.rootId, (handle) =>
        createFolder(handle, `${place.path}${name}`),
      );
    }
  }

  async function rename(tune: Tune): Promise<void> {
    const root = roots.find((other) => tune.id.startsWith(`${other.id}:`));
    const file = root?.files.find((other) => other.path === tune.fileName);
    const folderPath = tune.fileName.slice(
      0,
      tune.fileName.lastIndexOf("/") + 1,
    );
    const current = tune.fileName.slice(folderPath.length);
    const typed =
      (
        await ask({
          title: t("shell.ask.rename.title"),
          input: { label: t("shell.ask.rename.label"), value: current },
          confirmLabel: t("shell.ask.rename.confirm"),
          canCancel: true,
        })
      )?.trim() ?? "";
    const name = typed.toLowerCase().endsWith(ABC_EXTENSION)
      ? typed
      : `${typed}${ABC_EXTENSION}`;
    const path = `${folderPath}${name}`;
    const taken =
      root?.files.some(
        (other) => other.path.toLowerCase() === path.toLowerCase(),
      ) ?? false;
    const valid = typed !== "" && !FORBIDDEN_IN_NAMES.test(typed);
    if (taken && path !== tune.fileName) {
      await ask({
        title: t("shell.ask.renameTaken.title"),
        text: t("shell.ask.renameTaken.text", { name }),
        confirmLabel: t("common.ok"),
        canCancel: false,
      });
    } else if (root && file && valid && path !== tune.fileName) {
      // The tab of the file goes along under its new name - first, so the
      // folder is not seen without the file it shows.
      const renamed = fileTune(root.id, path, file.text);
      const oldId = tabId("folder", tune.id);
      const newId = tabId("folder", renamed.id);
      changeTab(oldId, {
        id: newId,
        libraryId: renamed.id,
        fileName: path,
        storageKey: newId,
      });
      setActiveId((id) => (id === oldId ? newId : id));
      await change(root.id, async (handle) => {
        await writeFolderFile(handle, path, file.text);
        await removeFolderFile(handle, tune.fileName);
      });
    }
  }

  /** Writes a copy of a file beside it, under a name that is free. */
  async function duplicate(tune: Tune): Promise<void> {
    const root = roots.find((other) => tune.id.startsWith(`${other.id}:`));
    const file = root?.files.find((other) => other.path === tune.fileName);
    if (root && file) {
      const path = copyPath(
        t,
        file.path,
        root.files.map((other) => other.path.toLowerCase()),
      );
      await change(root.id, (handle) =>
        writeFolderFile(handle, path, file.text),
      );
    }
  }

  async function remove(tune: Tune): Promise<void> {
    const root = roots.find((other) => tune.id.startsWith(`${other.id}:`));
    const sure =
      root !== undefined &&
      (await ask({
        title: t("shell.ask.deleteFile.title"),
        text: t("shell.ask.deleteFile.text", { name: tune.fileName }),
        confirmLabel: t("shell.ask.deleteFile.confirm"),
        canCancel: true,
      })) !== null;
    if (root && sure) {
      const id = tabId("folder", tune.id);
      dropTabs((tab) => tab.id === id);
      await change(root.id, (handle) =>
        removeFolderFile(handle, tune.fileName),
      );
    }
  }

  /** The handle between file list and tabs is dragged. */
  function resize(event: PointerEvent<HTMLDivElement>): void {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      setDragged(limitedWidth(event.clientX));
    }
  }

  function resetWidth(): void {
    setDragged(EXPLORER_WIDTH.initial);
    writeStorage(WIDTH_KEY, String(EXPLORER_WIDTH.initial));
  }

  useEffect(() => {
    let cancelled = false;
    void recallFolders().then(async (recalled) => {
      const waiting: FolderHandle[] = [];
      for (const handle of recalled) {
        if (!cancelled && (await hasAccess(handle, false))) {
          await addFolder(handle);
        } else {
          waiting.push(handle);
        }
      }
      if (!cancelled) {
        setRemembered(waiting);
        if (readPreferences().startup === "session") {
          restoreTabs();
        }
        setRestored(true);
      }
    });
    return () => {
      cancelled = true;
    };
    // Runs once: the folders of the last visit are looked up at the start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // Always the saving of the latest render, for the timer below.
    autoSaver.current = saveChanged;
  });

  useEffect(() => {
    const timer = autoSave
      ? window.setInterval(
          () => autoSaver.current(),
          autoSaveMinutes * MILLISECONDS_PER_MINUTE,
        )
      : null;
    return () => {
      if (timer !== null) {
        window.clearInterval(timer);
      }
    };
  }, [autoSave, autoSaveMinutes]);

  useEffect(() => {
    // What is saved from the page or in the Explorer shows up by itself.
    function look(): void {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    }
    const timer = hasFolders ? window.setInterval(look, FOLDER_POLL) : null;
    window.addEventListener("focus", look);
    return () => {
      if (timer !== null) {
        window.clearInterval(timer);
      }
      window.removeEventListener("focus", look);
    };
    // The refresh reads the latest state itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasFolders]);

  return (
    <div
      className="flex min-h-dvh flex-col lg:h-dvh"
      // The program brings its own menus: the one of the browser stays away.
      onContextMenu={(event) => event.preventDefault()}
      onDragOver={dragOver}
      onDragLeave={dragLeave}
      onDrop={drop}
      style={{ [WIDTH_VARIABLE]: `${width}px` } as CSSProperties}
    >
      {fileOver ? (
        <div className="border-accent bg-paper/70 text-ink pointer-events-none fixed inset-2 z-50 flex items-center justify-center rounded-xl border-2 border-dashed text-lg">
          {t("shell.drop.hint")}
        </div>
      ) : null}
      <MenuBar
        menus={menus()}
        message={message ? t(message) : ""}
        onSelect={select}
      />
      <ShortcutsDialog ref={shortcutsRef} />
      {settingsOpen ? (
        <SettingsDialog onClose={() => setSettingsOpen(false)} />
      ) : null}
      {aboutOpen ? <AboutDialog onClose={() => setAboutOpen(false)} /> : null}
      {exportOpen && active ? (
        <ExportDialog
          abc={active.draft}
          onChoice={(choice) => {
            setExportOpen(false);
            if (choice) {
              void savePdfs(
                printFiles(active.draft, choice, pdfName(active.fileName), {
                  score: t("shell.export.scoreName"),
                  unnamed: (number) => t("editor.voices.unnamed", { number }),
                  inTuning: (name, tuning) =>
                    t("shell.export.inTuning", {
                      name,
                      tuning: t(TUNING_LABELS[tuning]),
                    }),
                }),
              );
            }
          }}
        />
      ) : null}
      {asked ? (
        <AskDialog key={asked.id} question={asked} onAnswer={answer} />
      ) : null}
      <input
        ref={inputRef}
        type="file"
        accept=".abc"
        onChange={openFile}
        className="hidden"
      />
      <input
        ref={importRef}
        type="file"
        accept={MUSICXML_ENDINGS.join(",")}
        onChange={(event) => void importFile(event)}
        className="hidden"
      />
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {explorerHidden ? (
          // Folded up only a slim strip is left, to fold it open again.
          <button
            type="button"
            title={t("shell.explorer.expand")}
            aria-label={t("shell.explorer.expand")}
            onClick={() => hideExplorer(false)}
            className="border-line text-ink-soft hover:bg-paper hover:text-accent flex shrink-0 items-start justify-center border-b px-1 py-1 text-sm lg:w-5 lg:border-r lg:border-b-0"
          >
            »
          </button>
        ) : null}
        <aside
          className={`border-line flex shrink-0 flex-col border-b lg:w-(--explorer-width) lg:border-b-0 ${
            explorerHidden ? "hidden" : ""
          }`}
        >
          <TuneLibrary
            examples={tunes}
            folders={openFolders}
            canOpenFolders={canOpenFolders}
            remembered={remembered.map((handle) => handle.name).join(", ")}
            selectedId={active?.origin === listed ? active.libraryId : null}
            onSelect={look}
            onPin={(tune) => pin(tabId(listed, tune.id))}
            onPickFolder={() => void chooseFolder()}
            onReopenFolders={() => void reopenFolders()}
            onCreateFile={(place) => void createFile(place)}
            onCreateFolder={(place) => void createSubFolder(place)}
            onRefresh={() => void refresh()}
            onCloseFolder={(rootId) =>
              closeFolders((root) => root.id === rootId)
            }
            onRename={(tune) => void rename(tune)}
            onDelete={(tune) => void remove(tune)}
            onDuplicate={(tune) => void duplicate(tune)}
            onDownload={(tune) => download(tune.fileName, tune.abc)}
          />
          <button
            type="button"
            title={t("shell.explorer.collapse")}
            aria-label={t("shell.explorer.collapse")}
            onClick={() => hideExplorer(true)}
            className="border-line text-ink-soft hover:bg-paper hover:text-accent shrink-0 border-t px-2 py-0.5 text-right text-sm"
          >
            «
          </button>
        </aside>
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t("shell.explorer.widthLabel")}
          title={t("shell.explorer.widthHint")}
          onPointerDown={(event) =>
            event.currentTarget.setPointerCapture(event.pointerId)
          }
          onPointerMove={resize}
          onPointerUp={() => writeStorage(WIDTH_KEY, String(width))}
          onDoubleClick={resetWidth}
          className={`bg-line hover:bg-accent active:bg-accent hidden w-1 shrink-0 cursor-col-resize touch-none transition-colors ${
            explorerHidden ? "" : "lg:block"
          }`}
        />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {tabs.length > 0 ? (
            <div className="border-line bg-desk flex shrink-0 flex-wrap border-b md:flex-nowrap">
              <TabBar
                tabs={tabs.map((tab) => ({
                  id: tab.id,
                  name: tab.fileName.slice(tab.fileName.lastIndexOf("/") + 1),
                  path: pathParts(tab, t).join(PATH_SEPARATOR),
                  dirty: isDirty(tab),
                  preview: tab.preview,
                }))}
                activeId={activeId}
                onSelect={setActiveId}
                onPin={pin}
                onClose={closeTab}
                onCloseSeveral={closeTabs}
              />
              <div
                ref={setTransportSlot}
                // On a narrow screen the playback gets a row of its own,
                // below the tabs, so that neither is squeezed away.
                className="border-line flex w-full shrink-0 items-center overflow-x-auto border-t md:w-auto md:border-t-0"
              />
            </div>
          ) : null}
          {active ? (
            <FilePath
              parts={pathParts(active, t)}
              notice={
                active.notice ? t(active.notice) : tuningNotice(viewTuning, t)
              }
            />
          ) : null}
          <div className="min-h-0 flex-1 p-3 lg:overflow-y-auto">
            {active ? (
              <TuneView
                key={`${active.id}@${active.revision}@${viewTuning}`}
                ref={viewRef}
                abc={movedText(active.draft, viewTuning, true)}
                soundShift={soundShift(viewTuning)}
                viewNote={tuningNotice(viewTuning, t)}
                viewResetLabel={t("shell.menu.view.tuning", {
                  tuning: t(TUNING_LABELS[TUNINGS[0]]),
                })}
                onViewReset={() =>
                  updatePreferences({ viewTuning: TUNINGS[0] })
                }
                storageKey={active.storageKey}
                dirty={isDirty(active)}
                history={shownHistory}
                onChange={(draft) =>
                  changeTab(active.id, {
                    draft: movedText(draft, viewTuning, false),
                    preview: false,
                  })
                }
                onHistory={(history) =>
                  changeTab(active.id, {
                    history: movedHistory(history, viewTuning, false),
                  })
                }
                onSave={() => void save(active)}
                transportSlot={transportSlot}
                onSelection={setNoteSelected}
                toolbarHidden={toolbarHidden}
                onToolbarHidden={hideToolbar}
              />
            ) : (
              <div className="text-ink-soft flex flex-col gap-2 py-8 text-center">
                <p>{t("shell.empty.title")}</p>
                {hasFolders ? (
                  <p className="text-sm">{t("shell.empty.withFolders")}</p>
                ) : null}
                {/* The Windows program has no examples to point to. */}
                {!hasFolders && tunes.length > 0 ? (
                  <p className="text-sm">{t("shell.empty.withoutFolders")}</p>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * A text in another tuning - remembered, as the steps to undo repeat.
 *
 * @param abc - the ABC text of a file
 * @param tuning - the tuning the editor shows
 * @param written - into the tuning (true) or back to how it sounds
 * @returns the moved text
 */
function movedText(abc: string, tuning: Tuning, written: boolean): string {
  const key = `${written}:${tuning}:${abc}`;
  let moved = MOVED_TEXTS.get(key);
  if (moved === undefined) {
    moved = written ? toWritten(abc, tuning) : toSounding(abc, tuning);
    if (MOVED_TEXTS.size >= MOVED_LIMIT) {
      MOVED_TEXTS.clear();
    }
    MOVED_TEXTS.set(key, moved);
  }
  return moved;
}

/** The steps to undo and redo with their texts in another tuning. */
function movedHistory(
  history: History,
  tuning: Tuning,
  written: boolean,
): History {
  const moved = (step: History["past"][number]): History["past"][number] => ({
    ...step,
    abc: movedText(step.abc, tuning, written),
  });
  return tuning === TUNINGS[0]
    ? history
    : { past: history.past.map(moved), future: history.future.map(moved) };
}

/** The remark that the notes are not shown the way they are saved. */
function tuningNotice(tuning: Tuning, t: Translate): string {
  return tuning === TUNINGS[0]
    ? ""
    : t("shell.tuning.notice", { tuning: t(TUNING_LABELS[tuning]) });
}

/** Whether a tab has changes that are not saved yet. */
function isDirty(tab: Tab): boolean {
  return tab.draft !== tab.saved;
}

/** The id of the tab of a tune from a list. */
function tabId(origin: Origin, tuneId: string): string {
  return `${origin}:${tuneId}`;
}

/** A fresh tab for a tune from a list. */
function tabFor(tune: Tune, origin: Origin, rootId: string | null): Tab {
  const id = tabId(origin, tune.id);
  return {
    id,
    revision: 0,
    origin,
    rootId: origin === "folder" ? rootId : null,
    libraryId: tune.id,
    handle: null,
    fileName: tune.fileName,
    storageKey: origin === "folder" ? id : tune.id,
    draft: tune.abc,
    saved: tune.abc,
    disk: tune.abc,
    history: NO_HISTORY,
    notice: "",
    preview: false,
  };
}

/**
 * What becomes of a tab when the folder was read anew.
 *
 * @param tab - the tab
 * @param tune - its file as the folder has it now, if it is still there
 * @returns the tab to go on with - none for a file that is gone and has no
 *   changes to lose
 */
function followed(tab: Tab, tune: Tune | undefined): Tab[] {
  let kept: Tab[];
  if (tab.origin !== "folder" || tune?.abc === tab.disk) {
    kept = [tab];
  } else if (!tune) {
    kept = isDirty(tab) ? [tab] : [];
  } else if (isDirty(tab)) {
    kept = [{ ...tab, disk: tune.abc, notice: CHANGED_OUTSIDE }];
  } else {
    kept = [
      {
        ...tab,
        revision: tab.revision + 1,
        draft: tune.abc,
        saved: tune.abc,
        disk: tune.abc,
        history: NO_HISTORY,
      },
    ];
  }
  return kept;
}

/**
 * A name for the copy of a file.
 *
 * @param t - gives the texts of the language spoken
 * @param path - the path of the file to copy
 * @param taken - the paths that exist already, in lower case
 * @returns the path with the word for a copy behind the name, numbered if
 *   needed
 */
function copyPath(
  t: Translate,
  path: string,
  taken: readonly string[],
): string {
  const stem = path.toLowerCase().endsWith(ABC_EXTENSION)
    ? path.slice(0, -ABC_EXTENSION.length)
    : path;
  let count = 1;
  let copy = `${t("shell.copy.name", { name: stem })}${ABC_EXTENSION}`;
  while (taken.includes(copy.toLowerCase())) {
    count += 1;
    copy = `${t("shell.copy.numberedName", { name: stem, count })}${ABC_EXTENSION}`;
  }
  return copy;
}

/** Fills the whole screen with the program - or leaves that again. */
function toggleFullScreen(): void {
  if (document.fullscreenElement) {
    void document.exitFullscreen();
  } else {
    void document.documentElement.requestFullscreen();
  }
}

/** Where a file lies: its folder or collection first, its name last. */
function pathParts(tab: Tab, t: Translate): string[] {
  const parts = tab.fileName.split(PATH_SEPARATOR);
  if (tab.rootId) {
    parts.unshift(tab.rootId);
  } else if (tab.origin === "example") {
    parts.unshift(t(EXAMPLES_NAME));
  } else {
    // The browser never tells where a single file lies on the computer.
    parts.unshift(t(tab.handle ? SINGLE_NAME : UNPLACED_NAME));
  }
  return parts;
}

/** What saving does with a file, as the key of the text of the menu entry. */
function saveLabel(tab: Tab, hasFolder: boolean): MessageKey {
  let label: MessageKey = "shell.menu.file.saveAsDownload";
  if (tab.origin === "folder" || tab.handle) {
    label = "shell.menu.file.save";
  } else if (hasFolder) {
    label = "shell.menu.file.saveIntoFolder";
  }
  return label;
}

/** The files of an open folder as entries of the list, one per file. */
function tunesOfRoot(root: Root): Tune[] {
  return root.files.map((file) => fileTune(root.id, file.path, file.text));
}

/** A whole file as one entry: its text is edited and saved as it is. */
function fileTune(rootId: string, path: string, text: string): Tune {
  const abc = text.replaceAll("\r\n", "\n");
  const header = parseAbcHeader(abc);
  return {
    id: `${rootId}:${path}`,
    fileName: path,
    index: 0,
    title: header.title || path,
    composer: header.composer,
    abc,
  };
}

/** The id of the open folder a tune of the list lies in, if any. */
function rootIdOf(roots: readonly Root[], tune: Tune): string | null {
  return roots.find((root) => tune.id.startsWith(`${root.id}:`))?.id ?? null;
}

/** Whether a folder still holds what was read of it last time. */
function sameContent(root: Root, content: FolderContent): boolean {
  return (
    content.files.length === root.files.length &&
    content.files.every((file, index) => file === root.files[index]) &&
    content.folders.join("\n") === root.folders.join("\n")
  );
}

/** A width the file list may have. */
function limitedWidth(width: number): number {
  return Math.min(
    EXPLORER_WIDTH.most,
    Math.max(EXPLORER_WIDTH.least, Math.round(width)),
  );
}

/** The width of the file list the browser remembers, or the usual one. */
function readStoredWidth(): number {
  const stored = Number(readStorage(WIDTH_KEY));
  return stored > 0 ? limitedWidth(stored) : EXPLORER_WIDTH.initial;
}

/** Hands a text to the browser as a file to keep. */
function download(fileName: string, text: string): void {
  const name = fileName.toLowerCase().endsWith(ABC_EXTENSION)
    ? fileName
    : `${fileName}${ABC_EXTENSION}`;
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name.slice(name.lastIndexOf("/") + 1);
  link.click();
  URL.revokeObjectURL(url);
}

/** Whether the file list was folded up the last time. */
function readExplorerHidden(): boolean {
  return readStorage(EXPLORER_KEY) === "true";
}

/** Whether the bar of note signs was hidden the last time. */
function readToolbarHidden(): boolean {
  return readStorage(TOOLBAR_KEY) === "true";
}

/** For values that never change while the page is open. */
function subscribeToNothing(): () => void {
  return () => undefined;
}

/**
 * The name a PDF of a file is suggested under.
 *
 * @param fileName - the name of the file, maybe with its folders
 * @returns the name without folders and without its ending
 */
function pdfName(fileName: string): string {
  return fileName.replace(FILE_FOLDERS, "").replace(FILE_ENDING, "");
}
