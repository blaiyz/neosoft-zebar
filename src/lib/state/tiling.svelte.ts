/**
 * What the layout button and its flyout do to the workspace on the screen. Only the
 * bar knows which one that is, and only its autotiler can touch the windows.
 */
import { mergeDocuments } from "#lib/config_document.ts";
import { config, updateConfig } from "#lib/state/config.svelte.ts";
import {
  exceptionFor,
  isFixed,
  layoutKey,
  withException,
  type Exception,
  type Layout,
  type Size
} from "#lib/tiling/layouts.ts";
import { RemoteState } from "./remote_state.svelte.ts";

export type Place = {
  /** GlazeWM's id for the workspace. */
  id: string;
  /** The workspace's name in the GlazeWM config, which the settings go by. */
  name: string;
  label: string;
  monitor: Size & { number: number };
};

/** The workspace that the flyout is for, which the bar that opened it keeps current. */
export const flyoutPlace = new RemoteState<Place | null>("tiling.place", null);

const RESETS = "neosoft.tiling.resets";
const resets =
  typeof window === "undefined" ? undefined : new BroadcastChannel(RESETS);

/** Puts a workspace's windows back in their layout, from any window. */
export function resetWindows({ id }: Place) {
  resets?.postMessage(id);
}

/** Calls `reset` with the id of a workspace to reset, until it's stopped. */
export function onReset(reset: (workspaceId: string) => void) {
  // A channel doesn't hear itself, so a window that asks needs another one to answer.
  const channel = new BroadcastChannel(RESETS);
  channel.onmessage = ({ data }: MessageEvent<string>) => {
    reset(data);
  };
  return () => {
    channel.close();
  };
}

/** What a workspace uses when it has nothing of its own. */
const inheritedBy = ({ name, monitor }: Place) =>
  exceptionFor({ ...config.tiling, workspaces: {} }, name, monitor);

export const layoutAt = ({ name, monitor }: Place) =>
  withException(config.tiling, exceptionFor(config.tiling, name, monitor));

export const hasOwnLayout = ({ name }: Place) =>
  name in config.tiling.workspaces;

const save = ({ name }: Place, exception: Exception | undefined) =>
  updateConfig({ tiling: { workspaces: { [name]: exception } } });

/** Goes back to the layout of the workspace's monitor, or the default one. */
export const useDefaultLayout = (place: Place) => save(place, undefined);

/** Everything that makes a difference with a layout, to compare with another one. */
function effectOf(exception: Exception | undefined) {
  const { layout, options } = withException(config.tiling, exception);
  const { newWindows, forceLayout } = options;
  return JSON.stringify([
    layoutKey(layout, options),
    isFixed(layout) && [newWindows, forceLayout]
  ]);
}

/**
 * Changes a workspace's own settings. It starts from its monitor's when it has none, as
 * it would lose them otherwise, and has none again once they make no difference.
 */
export function changeLayout(place: Place, changes: Exception) {
  const inherited = inheritedBy(place);
  const own = config.tiling.workspaces[place.name] ?? inherited ?? {};
  const next: Exception = mergeDocuments($state.snapshot(own), changes);
  save(place, effectOf(next) === effectOf(inherited) ? undefined : next);
}

/** Picking the layout it already has puts back windows that were moved. */
export function pickLayout(place: Place, layout: Layout) {
  if (layout === layoutAt(place).layout) resetWindows(place);
  else changeLayout(place, { layout });
}

export function setAutoTiling(place: Place, isOn: boolean) {
  const { layout } = withException(config.tiling, inheritedBy(place));
  changeLayout(place, {
    layout: !isOn ? "off" : layout === "off" ? config.tiling.layout : layout
  });
}
