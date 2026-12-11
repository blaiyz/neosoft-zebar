import { currentWidget, startWidgetPreset } from "zebar";
import { RemoteState } from "./remote_state.svelte.ts";
import { holdSingleWindow, isLockHeld } from "./single_window.ts";

/** Whether the settings window is open, which only that window sets. */
export const settingsWindow = new RemoteState("settings.window", false);

export type SettingsPage = "appearance" | "tiling";

/**
 * The page a new settings window should start on. It's in `localStorage` because the
 * window can read that at once, before it shows any page.
 */
const PAGE_KEY = "neosoft.settings.page";

/** Held by the settings window for as long as it lives, and by no other. */
const WINDOW_LOCK = "neosoft.settings.window";
const CLOSE = "close";

// Messages are `CLOSE` or a page to go to. Closing is asked for with a message, not through `settingsWindow`, so that an
// answer about an older window arriving late can't close one that just opened.
const requests =
  typeof window === "undefined"
    ? undefined
    : new BroadcastChannel("neosoft.settings.requests");

/**
 * Opens the settings window, or closes it when it's open. The lock decides which,
 * because the browser lets go of it however the window ends, while
 * `settingsWindow` could be left saying it's open.
 */
export async function toggleSettings() {
  if (await isLockHeld(WINDOW_LOCK)) {
    requests?.postMessage(CLOSE);
    return;
  }

  await startSettings();
}

/** Opens the settings window on a page, or goes to that page when it's open. */
export async function openSettings(page: SettingsPage) {
  if (await isLockHeld(WINDOW_LOCK)) {
    requests?.postMessage(page);
    return;
  }

  localStorage.setItem(PAGE_KEY, page);
  await startSettings();
}

async function startSettings() {
  settingsWindow.value = false;
  await startWidgetPreset("settings", "default");
}

/** Closes the settings window, from inside it. */
export function closeSettings() {
  settingsWindow.value = false;
  void currentWidget().close();
}

/**
 * Call from the settings window once it has mounted. Only one can run, so a second
 * one closes itself, which also covers Zebar's tray menu opening another. `showPage` is
 * called right away, with the page that was asked for if there was one, and again
 * whenever another page is asked for.
 */
export function runSettingsWindow(showPage: (page: string | null) => void) {
  showPage(localStorage.getItem(PAGE_KEY));
  localStorage.removeItem(PAGE_KEY);

  const { stop } = holdSingleWindow(WINDOW_LOCK, settingsWindow, () => {
    if (requests) {
      requests.onmessage = ({ data }: MessageEvent<string>) => {
        if (data === CLOSE) closeSettings();
        else showPage(data);
      };
    }
  });
  return stop;
}
