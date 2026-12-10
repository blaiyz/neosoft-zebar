import { isOnPrimaryMonitor } from "#lib/state/monitor.svelte.ts";
import { providers } from "#lib/state/providers.svelte.ts";
import { RemoteState } from "#lib/state/remote_state.svelte.ts";
import { untrack } from "svelte";

/** How many readings each series keeps. */
export const HISTORY_LENGTH = 60;

/** Both directions come from the same reading, in bytes per second. */
type Traffic = { download: number; upload: number };

/**
 * Recent readings, for the flyouts to draw. The flyout window starts later than the
 * bar and can be closed, so it couldn't collect its own. Each provider's are shared
 * on their own, so that a reading only redraws the graphs that show it.
 */
export const history = {
  cpu: new RemoteState<number[]>("history.cpu", []),
  memory: new RemoteState<number[]>("history.memory", []),
  traffic: new RemoteState<Traffic[]>("history.traffic", [])
};

/** Adds each reading to the end of its series. */
function record<T>(series: RemoteState<T[]>, read: () => T | undefined) {
  $effect(() => {
    const reading = read();
    if (reading === undefined || !isOnPrimaryMonitor()) return;

    untrack(() => {
      series.value = [...series.value, reading].slice(-HISTORY_LENGTH);
    });
  });
}

/**
 * Call while a component of the bar initializes. Only the bar on the primary monitor
 * records, because every bar sees the same numbers.
 */
export function initHistory() {
  record(history.cpu, () => providers.cpu?.usage);
  record(history.memory, () => providers.memory?.usage);
  record(history.traffic, () => {
    const traffic = providers.network?.traffic;
    return traffic
      ? { download: traffic.received.bytes, upload: traffic.transmitted.bytes }
      : undefined;
  });
}
