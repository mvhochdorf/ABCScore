/**
 * What the program says about itself: its name, version, commit, copyright
 * and license.
 *
 * @module
 */
import type { MessageKey } from "@/lib/i18n/messages";
import packageInfo from "../../package.json";

/** The name of the program as shown to the user. */
export const APP_NAME = "ABCScore";

/** The key of the text that says what the program is, in a few words. */
export const APP_TAGLINE: MessageKey = "shell.about.tagline";

/** The version of the program, kept in package.json. */
export const APP_VERSION: string = packageInfo.version;

/** The commit the program was built from - empty when that is unknown. */
export const APP_GIT_SHA: string = process.env.NEXT_PUBLIC_GIT_SHA ?? "";

/**
 * Whether this is the Windows program and not the web page.
 *
 * @remarks
 * The program comes without the example tunes and without the simulator.
 */
export const IS_DESKTOP: boolean = process.env.NEXT_PUBLIC_DESKTOP === "1";

/** Where the source of the program lives. */
export const APP_REPOSITORY_URL =
  "https://github.com/abcscore/abcscore.github.io";

/** Where the newest setup of the Windows program can be downloaded. */
export const APP_DOWNLOAD_URL = `${APP_REPOSITORY_URL}/releases/latest`;

/** Where bugs are reported. */
export const APP_ISSUES_URL = `${APP_REPOSITORY_URL}/issues`;

/** Who holds the rights to the program. */
export const APP_COPYRIGHT = "Copyright © 2026 Timo Unger";

/** What the program is licensed under. */
export const APP_LICENSE = "GPL-3.0";

/** Where the license can be read. */
export const APP_LICENSE_URL = "https://www.gnu.org/licenses/gpl-3.0.html";
