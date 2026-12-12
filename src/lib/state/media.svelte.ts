import { providers } from "#lib/state/providers.svelte.ts";
import { RemoteState } from "#lib/state/remote_state.svelte.ts";
import type { MediaOutput } from "zebar";

/** How long the bar waits after the last player ends, in milliseconds. */
const LINGER_TIME = 2000;

let present = $state(false);

/**
 * Whether the bar has a player to show. It lasts a moment after the last one ends,
 * so that a gap between two sessions, as when a player switches tracks, doesn't
 * close the section.
 */
export const hasPlayer = () => present;

/** Call while the bar initializes. */
export function initMediaPresence() {
  $effect(() => {
    if (shownSession(providers.media)) {
      present = true;
      return;
    }
    const timer = setTimeout(() => {
      present = false;
    }, LINGER_TIME);
    return () => {
      clearTimeout(timer);
    };
  });
}

/**
 * A player picked by scrolling over the bar or from the Media flyout, which lasts
 * until Windows moves on to another, which `over` remembers. Shared, so that every
 * bar and the flyout agree on it.
 */
export const mediaChoice = new RemoteState<{
  sessionId: string;
  over: string | null;
} | null>("media.choice", null);

/** The player the bar shows. */
export function shownSession(media: MediaOutput | null) {
  const choice = mediaChoice.value;
  const currentId = media?.currentSession?.sessionId ?? null;
  const chosen =
    choice?.over === currentId
      ? media?.allSessions.find(
          ({ sessionId }) => sessionId === choice.sessionId
        )
      : undefined;
  return chosen ?? media?.currentSession ?? null;
}

/** Makes the bar show a player, until Windows moves on to another. */
export function chooseSession(media: MediaOutput | null, sessionId: string) {
  mediaChoice.value = {
    sessionId,
    over: media?.currentSession?.sessionId ?? null
  };
}
