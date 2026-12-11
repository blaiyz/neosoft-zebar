/**
 * Arranges the windows of the workspaces on this monitor into their layouts. The other
 * monitors have a bar of their own, which does the same for theirs.
 */
import { config, configStatus } from "#lib/state/config.svelte.ts";
import { openFlyout } from "#lib/state/flyouts.svelte.ts";
import { providers } from "#lib/state/providers.svelte.ts";
import {
  settingsFocus,
  settingsWindow
} from "#lib/state/settings_window.svelte.ts";
import { onReset } from "#lib/state/tiling.svelte.ts";
import { exceptionFor, withException } from "#lib/tiling/layouts.ts";
import type { Command } from "#lib/tiling/tree.ts";
import {
  forgetAttempt,
  hasDrag,
  tileWorkspace,
  withoutChanges,
  type Memory
} from "#lib/tiling/workspace.ts";
import { getWindows } from "#lib/utils/glaze_wm_utils.ts";
import { WmClient, WmEventType, type Monitor, type WmEvent } from "glazewm";

/**
 * After these, the next commands may be for windows that have changed, or take focus from
 * where it went. Moving and resizing windows doesn't cause any of them.
 */
const INTERRUPTIONS: readonly WmEventType[] = [
  WmEventType.WINDOW_MANAGED,
  WmEventType.WINDOW_UNMANAGED,
  WmEventType.FOCUS_CHANGED
];

/**
 * These say nothing about where windows are. Keeping out of changes to the tiling
 * direction also lets one made by hand last until the next window has focus.
 */
const IGNORED: readonly WmEventType[] = [
  WmEventType.APPLICATION_EXITING,
  WmEventType.BINDING_MODES_CHANGED,
  WmEventType.TILING_DIRECTION_CHANGED
];

/**
 * Whether a window of the pack has focus that would lose it to one that GlazeWM focuses.
 * The flyout would close, and the settings would end up behind it. GlazeWM hears which
 * window has focus once they're gone. A flyout closes without focus, so an open one has it.
 */
const isPackInFront = () =>
  openFlyout.value !== null || (settingsWindow.value && settingsFocus.value);

/** How long to wait for a drag to end before looking again, in milliseconds. */
const DRAG_WAIT = 500;

let latest = $state.raw<Monitor[] | null>(null);

/**
 * The monitors as the autotiler last saw them, or `null` while it's off. It looks again
 * after it has moved windows, which the provider isn't told about.
 */
export const latestMonitors = () => latest;

/**
 * It has a connection of its own, because the provider's workspaces can be behind what
 * GlazeWM has, and a plan for windows that have moved since would misplace them.
 */
class Autotiler {
  private readonly client = new WmClient();
  private memories = new Map<string, Memory>();
  /** Whether it has been connected, as nothing can be sent before that. */
  private hasStarted = false;
  private isStopped = false;
  private isPaused = false;
  private isRunning = false;
  /** Whether something changed since the windows were last looked at. */
  private isWaiting = false;
  private isInterrupted = false;
  /** The window that had focus when the commands were made, until focus moves on. */
  private focused: string | undefined;
  private dragTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // The client only tells one of those waiting for it that it has connected, and it
    // waits itself, so anything sent before that could wait forever.
    this.client.onConnect(() => {
      if (!this.isStopped) this.start().catch(this.report);
      // Closing the connection doesn't call off a reconnect that was already due.
      else this.client.closeConnection().catch(() => {});
    });
  }

  stop() {
    this.isStopped = true;
    clearTimeout(this.dragTimer);
    latest = null;
    this.client.closeConnection().catch(() => {});
  }

  /** Looks at the windows again, now or once it's connected and done with the last time. */
  update() {
    this.isWaiting = true;
    if (this.hasStarted && !this.isRunning) void this.run();
  }

  /** Puts the windows of a workspace back, if it's on this monitor. */
  reset(workspaceId: string) {
    const memory = this.memories.get(workspaceId);
    if (!memory) return;
    this.memories.set(workspaceId, withoutChanges(memory));
    this.update();
  }

  private report = (error: unknown) => {
    // A window that closes fails the commands for it, and so does everything that's sent
    // after closing the connection. What was sent before that never gets an answer.
    if (!this.isStopped && !this.isInterrupted) {
      console.error("Auto tiling failed:", error);
    }
  };

  /** Runs on every connection. The client keeps its subscriptions when it reconnects. */
  private async start() {
    if (!this.hasStarted) {
      this.hasStarted = true;
      await this.client.subscribe(WmEventType.ALL, (event) => {
        this.onEvent(event);
      });
    }
    this.isPaused = await this.queryPaused();
    this.update();
  }

  private onEvent(event: WmEvent) {
    if (IGNORED.includes(event.eventType)) return;
    if (event.eventType === WmEventType.PAUSE_CHANGED) {
      this.isPaused = event.isPaused;
    }
    const isExpected =
      event.eventType === WmEventType.FOCUS_CHANGED &&
      event.focusedContainer.id === this.focused;
    if (INTERRUPTIONS.includes(event.eventType) && !isExpected) {
      this.isInterrupted = true;
      if (event.eventType === WmEventType.FOCUS_CHANGED) {
        this.focused = undefined;
      }
    }
    this.update();
  }

  private async queryPaused() {
    try {
      // GlazeWM answers with the value itself, which the package's types don't have.
      const answer: unknown = await this.client.queryPaused();
      return answer === true;
    } catch {
      // Before 3.7, GlazeWM doesn't have this query.
      return false;
    }
  }

  private async run() {
    this.isRunning = true;
    while (this.isWaiting && !this.isStopped) {
      this.isWaiting = false;
      await this.tile().catch(this.report);
    }
    this.isRunning = false;
  }

  private async tile() {
    const { monitors } = await this.client.queryMonitors();
    if (this.isStopped) return;
    latest = monitors;
    if (this.isPaused) return;

    this.isInterrupted = false;
    this.focused = monitors
      .flatMap(({ children }) => children)
      .flatMap(getWindows)
      .find(({ hasFocus }) => hasFocus)?.id;
    const currentId = providers.glazewm?.currentMonitor.id;
    const index = monitors.findIndex(({ id }) => id === currentId);
    const monitor = monitors[index];
    if (!monitor) return;

    // Nothing reads this reactively.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const memories = new Map<string, Memory>();
    const commands: Command[] = [];
    const arranged: Memory[] = [];
    for (const workspace of monitor.children) {
      const { layout, options } = withException(
        config.tiling,
        exceptionFor(config.tiling, workspace.name, {
          width: monitor.width,
          height: monitor.height,
          number: index + 1
        })
      );
      if (layout === "off") continue;

      const previous = this.memories.get(workspace.id);
      const result = tileWorkspace(
        workspace,
        layout,
        options,
        previous,
        !isPackInFront()
      );
      const memory = result?.memory ?? previous;
      if (memory) memories.set(workspace.id, memory);
      if (!result) continue;
      commands.push(...result.commands);
      // Moving a window that isn't focused has no event, so it looks again by itself.
      if (result.arranged) {
        this.isWaiting = true;
        arranged.push(result.memory);
      }
    }
    this.memories = memories;

    // Letting go of a window that was resized has no event.
    clearTimeout(this.dragTimer);
    if (monitor.children.some(hasDrag)) {
      this.dragTimer = setTimeout(() => {
        this.update();
      }, DRAG_WAIT);
    }

    for (const { id, text } of commands) {
      // The move before it may have taken focus, which has to be given back even then.
      const givesBack = text.startsWith("focus") && id === this.focused;
      if (this.isStopped || (this.isInterrupted && !givesBack)) {
        arranged.forEach(forgetAttempt);
        return;
      }
      await this.client.runCommand(text, id);
    }
  }
}

/** Call while the bar's page initializes. */
export function initAutotiler() {
  let autotiler: Autotiler | null = null;
  const isOn = $derived(
    configStatus.loaded && config.autoTiling && providers.glazewm !== null
  );
  // A monitor that was disconnected comes back with another id.
  const monitorId = $derived(providers.glazewm?.currentMonitor.id);

  $effect(() => {
    // The mock only shows the bar, and this would reach the real GlazeWM.
    if (!isOn || import.meta.env.MODE === "mock") return;

    const started = new Autotiler();
    autotiler = started;
    const stopListening = onReset((id) => {
      started.reset(id);
    });
    return () => {
      stopListening();
      started.stop();
      autotiler = null;
    };
  });

  $effect(() => {
    // Any change to these can change where windows belong.
    JSON.stringify([config.tiling, monitorId]);
    autotiler?.update();
  });
}
