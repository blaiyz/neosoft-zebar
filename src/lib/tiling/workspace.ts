/**
 * Decides what to do with the windows of a workspace, from how they're arranged now and
 * what it remembers of them from last time.
 */
import { getWindows } from "#lib/utils/glaze_wm_utils.ts";
import {
  ContainerType,
  WindowType,
  type SplitContainer,
  type Window,
  type Workspace
} from "glazewm";
import {
  aimAhead,
  arrange,
  matches,
  readOrder,
  readShares,
  resize,
  tidy,
  type Shares
} from "./arrange.ts";
import {
  layoutKey,
  planLayout,
  splitAxis,
  type Layout,
  type Plan,
  type Options
} from "./layouts.ts";
import { byFocus, leavesOf, Tree, type Command } from "./tree.ts";

/** How many times in a row it tries to arrange the same windows. */
const MAX_ATTEMPTS = 3;

export type Memory = {
  /**
   * The windows in the order of the layout. Ones that are floating or minimized keep
   * their place for when they're back.
   */
  order: string[];
  /** The windows that were tiling. */
  tiled: string[];
  /** The layout and the settings it goes by. */
  options: string;
  /** Where the layout had the windows, or `null` if it wasn't followed. */
  plan: Plan<string> | null;
  /** The size of each window, which can differ from the layout's. */
  shares: Shares;
  /** Whether the windows were moved by hand, which turns the layout off for them. */
  byHand: boolean;
  /** How many times the windows were arranged since they were last in place. */
  attempts: number;
};

/**
 * The same windows in the same order, but as if their layout had just been picked, which
 * puts back the ones that were moved or resized by hand.
 */
export const withoutChanges = (memory: Memory): Memory => ({
  ...memory,
  options: ""
});

/**
 * Doesn't count the last attempt, as being cut short says nothing about the layout. One is
 * always left, since windows that are halfway would pass for moved by hand without it.
 */
export function forgetAttempt(memory: Memory) {
  memory.attempts = Math.max(memory.attempts - 1, 1);
}

type Result = {
  memory: Memory;
  commands: Command[];
  /** Whether windows were moved or resized, so that the result should be looked at. */
  arranged: boolean;
};

function focusedWindow({
  children,
  childFocusOrder
}: Workspace | SplitContainer): Window | undefined {
  const focused = children.find(({ id }) => id === childFocusOrder[0]);
  return focused?.type === ContainerType.SPLIT
    ? focusedWindow(focused)
    : focused;
}

/** Whether a window is being moved or resized with the mouse. */
export const hasDrag = (workspace: Workspace) =>
  getWindows(workspace).some(
    (window) => "activeDrag" in window && window.activeDrag
  );

/** A window that's being dragged or is fullscreen goes back to its place by itself. */
const isBusy = (workspace: Workspace) =>
  focusedWindow(workspace)?.state.type === WindowType.FULLSCREEN ||
  hasDrag(workspace);

/** Puts the tiling windows in a new order, around the places of the ones that aren't. */
function reorder(order: string[], tiled: string[]) {
  const next = tiled.values();
  const reordered = order.map((id) =>
    tiled.includes(id) ? (next.next().value as string) : id
  );
  return [...reordered, ...next];
}

function insert(
  order: string[],
  added: string[],
  spot: Options["newWindows"],
  focused: string | undefined
) {
  if (spot === "first") return [...added, ...order];
  const index = focused === undefined ? -1 : order.indexOf(focused);
  return spot === "last" || index < 0
    ? [...order, ...added]
    : order.toSpliced(index + 1, 0, ...added);
}

/** The sizes to keep after windows were opened or closed, as they may have been set by hand. */
function sizesToKeep(
  tree: Tree,
  plan: Plan<string>,
  added: string[],
  previous: Memory | undefined
): Shares {
  if (!previous) return new Map();
  // The sizes may not have been set yet.
  if (previous.attempts > 0) return previous.shares;

  // Without the new windows, the others go back to the sizes they had.
  const before = tree.clone();
  for (const id of added) before.close(id);
  if (previous.plan && matches(before, previous.plan)) {
    return readShares(before, previous.plan);
  }

  const kept = new Map(previous.shares);
  for (const [path, sizes] of readShares(tree, plan)) {
    if (kept.get(path)?.length === sizes.length) kept.set(path, sizes);
  }
  return kept;
}

/** Splits the focused window by its shape, and leaves the rest as it is. */
function splitFocused(tree: Tree, windows: Window[], minRatio: number) {
  tidy(tree);
  const { focused } = tree;
  const window = windows.find(({ id }) => id === focused?.id);
  if (window) tree.aim(window.id, splitAxis(window, minRatio));
}

/**
 * What to do with the windows of a workspace now, or `null` if they should be left
 * alone for the moment. `mayFocus` is whether it can give focus back to the window that
 * had it in the workspace.
 */
export function tileWorkspace(
  workspace: Workspace,
  layout: Layout,
  tiling: Options,
  previous: Memory | undefined,
  mayFocus = true
): Result | null {
  const windows = getWindows(workspace);
  if (isBusy(workspace)) return null;

  const tree = Tree.from(workspace, mayFocus);
  const tiled = leavesOf(tree.root).map(({ id }) => id);
  const isTiled = (id: string) => tiled.includes(id);
  const options = layoutKey(layout, tiling);

  const known = (previous?.order ?? []).filter((id) =>
    windows.some((window) => window.id === id)
  );
  const added = tiled.filter((id) => !known.includes(id));
  const memory: Memory = {
    order: known,
    tiled,
    options,
    plan: null,
    shares: new Map(),
    byHand: false,
    attempts: 0
  };
  if (tiled.length === 0) return { memory, commands: [], arranged: false };

  const leaveAsIs = (byHand: boolean): Result => {
    splitFocused(tree, windows, tiling.minAspectRatio);
    Object.assign(memory, { order: reorder(known, tiled), byHand });
    return { memory, commands: tree.commands, arranged: false };
  };
  if (layout === "smart") return leaveAsIs(false);

  const planFor = <T>(places: T[]) =>
    planLayout(layout, {
      windows: places,
      options: tiling,
      area: workspace
    });
  const positions = planFor([...tiled.keys()]);
  const hasNewWindows =
    !previous ||
    previous.tiled.length !== tiled.length ||
    !previous.tiled.every(isTiled);
  // A monitor with another shape can change the layout too.
  const hasNewLayout =
    previous?.options !== options ||
    (!hasNewWindows &&
      previous.plan !== null &&
      JSON.stringify(previous.plan) !==
        JSON.stringify(planFor(previous.order.filter(isTiled))));
  const wasByHand = previous?.byHand === true && !tiling.forceLayout;
  if (wasByHand && !hasNewLayout && tiled.length > 1) return leaveAsIs(true);

  // The order on the screen counts where the layout wasn't followed before.
  const opened = byFocus(tree.root).find(({ id }) => known.includes(id))?.id;
  memory.order = !previous?.plan
    ? reorder(known, readOrder(tree, positions) ?? tiled)
    : insert(known, added, tiling.newWindows, opened);

  let plan = planFor(memory.order.filter(isTiled));
  let isPlaced = matches(tree, plan);
  const isNew = hasNewWindows || hasNewLayout;
  const attempts = isNew ? 0 : previous.attempts;

  if (!isPlaced && !isNew && attempts === 0 && !tiling.forceLayout) {
    const moved = readOrder(tree, positions);
    if (!moved) return leaveAsIs(true);
    memory.order = reorder(memory.order, moved);
    plan = planFor(moved);
    isPlaced = matches(tree, plan);
  }

  let arranged = tree;
  // Windows that were in place already when it first saw them keep their sizes.
  const isSettled =
    isPlaced && (!previous || !(isNew || attempts > 0 || tiling.forceLayout));
  if (!isSettled && attempts < MAX_ATTEMPTS) {
    const result = arrange(tree, plan);
    if (result) {
      arranged = result;
      isPlaced = true;
      const kept =
        hasNewLayout || tiling.forceLayout
          ? (new Map() as Shares)
          : sizesToKeep(tree, plan, added, previous);
      resize(arranged, plan, kept);
    }
  }
  if (!isPlaced) {
    if (attempts !== Infinity) {
      console.warn(
        `Couldn't arrange the windows of workspace ${workspace.name}`
      );
    }
    memory.attempts = Infinity;
    return { memory, commands: [], arranged: false };
  }

  const wasArranged = arranged.commands.length > 0;
  if (wasArranged) memory.attempts = attempts + 1;
  memory.plan = plan;
  memory.shares = readShares(arranged, plan);

  tidy(arranged);
  aimAhead(arranged, (next) =>
    planFor(
      insert(
        memory.order.filter(isTiled),
        [next],
        tiling.newWindows,
        arranged.focused?.id
      )
    )
  );
  return { memory, commands: arranged.commands, arranged: wasArranged };
}
