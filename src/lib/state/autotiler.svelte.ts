/**
 * Arranges the windows of the workspaces on this monitor into their layouts. The other
 * monitors have a bar of their own, which does the same for theirs.
 */
import { config, configStatus } from "#lib/state/config.svelte.ts";
import { providers } from "#lib/state/providers.svelte.ts";
import { onReset } from "#lib/state/tiling.svelte.ts";
import { exceptionFor, withException } from "#lib/tiling/layouts.ts";
import type { Command } from "#lib/tiling/tree.ts";
import {
  tileWorkspace,
  withoutChanges,
  type Memory
} from "#lib/tiling/workspace.ts";
import { WmClient, WmEventType, type Monitor, type WmEvent } from "glazewm";

/** After these, the windows aren't the ones that the next commands were made for. */
const INTERRUPTIONS: readonly WmEventType[] = [
  WmEventType.WINDOW_MANAGED,
  WmEventType.WINDOW_UNMANAGED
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
  private isSubscribed = false;
  private isStopped = false;
  private isPaused = false;
  private isRunning = false;
  /** Whether something changed since the windows were last looked at. */
  private isWaiting = false;
  private isInterrupted = false;

  constructor() {
    // The client only tells one of those waiting for it that it has connected, and it
    // waits itself, so anything sent before that could wait forever.
    this.client.onConnect(() => {
      this.start().catch(this.report);
    });
  }

  stop() {
    this.isStopped = true;
    latest = null;
    this.client.closeConnection().catch(() => {});
  }

  /** Looks at the windows again, now or once it's done with the last time. */
  update() {
    this.isWaiting = true;
    if (!this.isRunning) void this.run();
  }

  /** Puts the windows of a workspace back, if it's on this monitor. */
  reset(workspaceId: string) {
    const memory = this.memories.get(workspaceId);
    if (!memory) return;
    this.memories.set(workspaceId, withoutChanges(memory));
    this.update();
  }

  private report = (error: unknown) => {
    // A window that closes fails the commands for it, and closing the connection fails
    // whatever was still going on.
    if (!this.isStopped && !this.isInterrupted) {
      console.error("Auto tiling failed:", error);
    }
  };

  /** Runs on every connection. The client keeps its subscriptions when it reconnects. */
  private async start() {
    if (!this.isSubscribed) {
      this.isSubscribed = true;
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
    if (INTERRUPTIONS.includes(event.eventType)) this.isInterrupted = true;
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
    const currentId = providers.glazewm?.currentMonitor.id;
    const { monitors } = await this.client.queryMonitors();
    if (this.isStopped) return;
    latest = monitors;
    if (this.isPaused) return;

    this.isInterrupted = false;
    const index = monitors.findIndex(({ id }) => id === currentId);
    const monitor = monitors[index];
    if (!monitor) return;

    // Nothing reads this reactively.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const memories = new Map<string, Memory>();
    const commands: Command[] = [];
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
      const result = tileWorkspace(workspace, layout, options, previous);
      const memory = result?.memory ?? previous;
      if (memory) memories.set(workspace.id, memory);
      if (!result) continue;
      commands.push(...result.commands);
      // Moving a window that isn't focused has no event, so it looks again by itself.
      if (result.arranged) this.isWaiting = true;
    }
    this.memories = memories;

    for (const { id, text } of commands) {
      if (this.isInterrupted || this.isStopped) return;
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
    // Any change to the settings can change where windows belong.
    JSON.stringify(config.tiling);
    autotiler?.update();
  });
}
