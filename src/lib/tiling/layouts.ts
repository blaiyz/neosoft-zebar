import type { Config } from "#lib/config_schema.ts";
import { isLeaf, otherAxis, type Axis, type TreeNode } from "./tree.ts";

export type Tiling = Config["tiling"];
export type Layout = Tiling["layout"];
/** What a workspace or monitor can set for itself. */
export type Exception = Tiling["workspaces"][string];
/** The settings that a layout goes by. */
export type Options = Omit<Tiling, "layout" | "workspaces" | "monitors">;
/** The layouts with a shape that only depends on how many windows there are. */
export type FixedLayout = Exclude<Layout, "smart">;

export const layoutNames: Record<Layout, string> = {
  dwindle: "Dwindle",
  spiral: "Spiral",
  master: "Master stack",
  center: "Centered master",
  columns: "Columns",
  rows: "Rows",
  grid: "Grid",
  smart: "Smart split"
};

export type Size = { width: number; height: number };

/** Where windows belong, as the same nested splits that GlazeWM uses. */
export type Plan<T> = T | PlanSplit<T>;
export type PlanSplit<T> = {
  axis: Axis;
  children: Plan<T>[];
  /** The share each child gets, adding up to 1. */
  sizes: number[];
};

type Request<T> = { windows: T[]; options: Options; area: Size };

export const isSplit = <T>(plan: Plan<T>): plan is PlanSplit<T> =>
  typeof plan === "object" && plan !== null && "axis" in plan;

/** Where the windows of a workspace are now, whatever its layout. */
export const planOf = (node: TreeNode): Plan<string> =>
  isLeaf(node)
    ? node.id
    : {
        axis: node.axis,
        children: node.children.map(planOf),
        sizes: node.children.map(({ size }) => size)
      };

/** Where a window is, as shares of the whole workspace. */
export type Box<T> = {
  window: T;
  x: number;
  y: number;
  width: number;
  height: number;
};

/** Where a plan puts each of its windows. */
export function boxesOf<T>(
  plan: Plan<T>,
  space = { x: 0, y: 0, width: 1, height: 1 }
): Box<T>[] {
  if (!isSplit(plan)) return [{ window: plan, ...space }];

  const { x, y, width, height } = space;
  let start = 0;
  return plan.children.flatMap((child, index) => {
    const share = plan.sizes[index] ?? 0;
    const part =
      plan.axis === "horizontal"
        ? { x: x + start * width, y, width: share * width, height }
        : { x, y: y + start * height, width, height: share * height };
    start += share;
    return boxesOf(child, part);
  });
}

/** The names of the settings that decide where a layout puts its windows. */
export function settingsOf(
  layout: Layout | "off",
  { splitByRatio }: Options
): {
  splitting: ("splitByRatio" | "minAspectRatio")[];
  master: (keyof Options["master"])[];
} {
  switch (layout) {
    case "dwindle":
    case "spiral":
      return {
        splitting: splitByRatio
          ? ["splitByRatio", "minAspectRatio"]
          : ["splitByRatio"],
        master: []
      };
    case "master":
      return { splitting: [], master: ["side", "size", "count"] };
    case "center":
      return { splitting: [], master: ["size", "count"] };
    case "smart":
      return { splitting: ["minAspectRatio"], master: [] };
    default:
      return { splitting: [], master: [] };
  }
}

/** A layout with the settings it goes by, as text to compare with another one. */
export function layoutKey(layout: Layout | "off", options: Options) {
  const { splitting, master } = settingsOf(layout, options);
  return JSON.stringify([
    layout,
    splitting.map((name) => options[name]),
    master.map((name) => options.master[name])
  ]);
}

/** Whether a layout arranges windows, instead of splitting the focused one or nothing. */
export const isFixed = (layout: Layout | "off"): layout is FixedLayout =>
  layout !== "smart" && layout !== "off";

const isWide = ({ width, height }: Size) => width >= height;

/** The direction to split an area in, going by its shape. */
export const splitAxis = ({ width, height }: Size, minRatio: number): Axis =>
  width / height >= minRatio ? "horizontal" : "vertical";

function split<T>(
  axis: Axis,
  children: Plan<T>[],
  sizes = children.map(() => 1 / children.length)
): Plan<T> {
  const [only] = children;
  return only !== undefined && children.length === 1
    ? only
    : { axis, children, sizes };
}

/** Each window takes its share of what the ones before it left over. */
function dwindle<T>(
  { windows, options, area }: Request<T>,
  spiral: boolean
): Plan<T> {
  const { splitByRatio, minAspectRatio: minRatio } = options;

  const fill = (
    [first, ...rest]: T[],
    space: Size,
    axis: Axis,
    level: number
  ): Plan<T> => {
    if (rest.length === 0) return first as T;

    const divided = (count: number): Size =>
      axis === "horizontal"
        ? { width: space.width / count, height: space.height }
        : { width: space.width, height: space.height / count };

    // An area that should be split the same way again is divided evenly instead, so
    // a tall monitor gets a few equal rows.
    let count = 2;
    while (
      splitByRatio &&
      count <= rest.length &&
      splitAxis(divided(count), minRatio) === axis
    ) {
      count++;
    }

    const left = divided(count);
    const placed = [first as T, ...rest.slice(0, count - 2)];
    const remaining = fill(
      rest.slice(count - 2),
      left,
      splitByRatio ? splitAxis(left, minRatio) : otherAxis(axis),
      level + 1
    );
    const children: Plan<T>[] = [...placed, remaining];
    // The first two turns go right and down, and the next two back left and up.
    const backwards = spiral && level % 4 > 1;
    return split(axis, backwards ? children.reverse() : children);
  };

  const along = isWide(area) ? "horizontal" : "vertical";
  return fill(
    windows,
    area,
    splitByRatio ? splitAxis(area, minRatio) : along,
    0
  );
}

function masterStack<T>({ windows, options, area }: Request<T>): Plan<T> {
  const { count, size, side: chosen } = options.master;
  const side = chosen === "auto" ? (isWide(area) ? "left" : "top") : chosen;
  const axis = side === "left" || side === "right" ? "horizontal" : "vertical";
  const across = otherAxis(axis);
  if (windows.length <= count) return split(across, windows);

  const share = size / 100;
  const masters = split(across, windows.slice(0, count));
  const stack = split(across, windows.slice(count));
  return side === "left" || side === "top"
    ? split(axis, [masters, stack], [share, 1 - share])
    : split(axis, [stack, masters], [1 - share, share]);
}

function centeredMaster<T>({ windows, options, area }: Request<T>): Plan<T> {
  const { count, size } = options.master;
  const axis = isWide(area) ? "horizontal" : "vertical";
  const across = otherAxis(axis);
  if (windows.length <= count) return split(across, windows);

  const share = size / 100;
  const masters = split(across, windows.slice(0, count));
  const others = windows.slice(count);
  // The end gets the first one, so the master only moves once there's a third.
  const end = split(
    across,
    others.filter((_, index) => index % 2 === 0)
  );
  if (others.length === 1) {
    return split(axis, [masters, end], [share, 1 - share]);
  }

  const start = split(
    across,
    others.filter((_, index) => index % 2 === 1)
  );
  const edge = (1 - share) / 2;
  return split(axis, [start, masters, end], [edge, share, edge]);
}

/** Rows that fill up from the top, with the last one sharing out what it has. */
function grid<T>({ windows, area }: Request<T>): Plan<T> {
  const root = Math.sqrt(windows.length);
  const columns = isWide(area) ? Math.ceil(root) : Math.floor(root);
  const rows: Plan<T>[] = [];
  for (let start = 0; start < windows.length; start += columns) {
    rows.push(split("horizontal", windows.slice(start, start + columns)));
  }
  return split("vertical", rows);
}

const layouts: Record<FixedLayout, <T>(request: Request<T>) => Plan<T>> = {
  dwindle: (request) => dwindle(request, false),
  spiral: (request) => dwindle(request, true),
  master: masterStack,
  center: centeredMaster,
  columns: ({ windows }) => split("horizontal", windows),
  rows: ({ windows }) => split("vertical", windows),
  grid
};

/** Where each window belongs in a layout. There has to be at least one window. */
export const planLayout = <T>(
  layout: FixedLayout,
  request: Request<T>
): Plan<T> => layouts[layout](request);

/** The shapes that can have a layout of their own, whichever monitor has them. */
const monitorShapes: Record<string, (size: Size) => boolean> = {
  vertical: ({ width, height }) => height > width,
  ultrawide: ({ width, height }) => width >= height * 2
};

/** The settings with those of an exception in place of the ones it has. */
export const withException = (
  { layout, ...defaults }: Tiling,
  exception: Exception = {}
) => ({
  layout: exception.layout ?? layout,
  options: {
    splitByRatio: exception.splitByRatio ?? defaults.splitByRatio,
    minAspectRatio: exception.minAspectRatio ?? defaults.minAspectRatio,
    master: {
      side: exception.master?.side ?? defaults.master.side,
      size: exception.master?.size ?? defaults.master.size,
      count: exception.master?.count ?? defaults.master.count
    },
    newWindows: exception.newWindows ?? defaults.newWindows,
    forceLayout: exception.forceLayout ?? defaults.forceLayout
  }
});

/**
 * What a workspace has instead of the default layout, if anything. Its own comes first,
 * then its monitor's by number, then by shape. Monitors are numbered from the left,
 * starting at 1.
 */
export function exceptionFor(
  { workspaces, monitors }: Tiling,
  workspace: string,
  monitor: Size & { number: number }
): Exception | undefined {
  const shape = Object.keys(monitorShapes).find(
    (name) => name in monitors && monitorShapes[name]?.(monitor)
  );
  return (
    workspaces[workspace] ??
    monitors[monitor.number] ??
    (shape === undefined ? undefined : monitors[shape])
  );
}
