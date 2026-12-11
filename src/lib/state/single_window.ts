import { invoke } from "@tauri-apps/api/core";
import { currentWidget } from "zebar";
import type { RemoteState } from "./remote_state.svelte.ts";

/**
 * Whether a window holds `lock`. Unlike a `running` state, this can't be left saying
 * yes by a window that ended without saying it had stopped.
 */
export async function isLockHeld(lock: string) {
  const { held = [] } = await navigator.locks.query();
  return held.some(({ name }) => name === lock);
}

/**
 * Shows this window if it's hidden, and gives it focus, as long as the last press was on
 * one of the pack's windows. It does nothing to a window that's already showing.
 */
export async function showWindow() {
  await currentWidget().tauriWindow.show();
  // Showing a window rewrites its style, which drops the tool window style that Zebar
  // gave it to keep it off the taskbar, and Windows gives it a button there. This is
  // Zebar's own command, which its client doesn't export.
  await invoke("set_skip_taskbar", { skip: true }).catch((error: unknown) => {
    console.error("Error keeping the window off the taskbar:", error);
  });
}

/**
 * Keeps a widget to one window. The first to take `lock` holds it for as long as
 * it lives, says so in `running`, and calls `start`. Any other closes itself. The
 * browser lets go of a lock however the window ends, so a window that crashed
 * doesn't block the next one.
 */
export function holdSingleWindow(
  lock: string,
  running: RemoteState<boolean>,
  start?: () => void | Promise<void>
) {
  let holding = false;
  let letGo = () => {};

  const onPageHide = () => {
    if (holding) running.value = false;
  };
  addEventListener("pagehide", onPageHide);

  void navigator.locks.request(lock, { ifAvailable: true }, async (held) => {
    if (!held) {
      await currentWidget().close();
      return;
    }

    holding = true;
    running.value = true;
    try {
      await start?.();
    } catch (error) {
      console.error("Error starting the window:", error);
    }
    // Held for as long as the window lives, whatever starting it did, unless it
    // lets go first.
    await new Promise<void>((resolve) => {
      letGo = resolve;
    });
  });

  return {
    /** Removes its listener. */
    stop: () => {
      removeEventListener("pagehide", onPageHide);
    },
    /**
     * Says that the window has stopped, and lets go of the lock, for a window that's
     * about to close itself. A new one can then start without waiting for it to go.
     */
    release: () => {
      if (!holding) return;
      holding = false;
      running.value = false;
      letGo();
    }
  };
}
