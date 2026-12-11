import {
  planLayout,
  settingsOf,
  type Layout,
  type Options,
  type Plan,
  type Size
} from "./layouts.ts";

/** How many windows show a layout best, where it isn't `DEFAULT_COUNT`. */
const COUNTS: Partial<Record<Layout, number>> = {
  columns: 3,
  rows: 3,
  grid: 4,
  master: 4
};
const DEFAULT_COUNT = 5;
/** Vertical and ultrawide monitors are drawn small, so any more are hard to make out. */
const MOST_ON_LONG = 4;
const isLong = ({ width, height }: Size) =>
  width < height || width >= height * 2;

/** Smart split has no shape of its own, so this is only one it can end up in. */
function smartPlan(isWide: boolean): Plan<number> {
  const half = [0.5, 0.5];
  const pair = (first: number): Plan<number> => ({
    axis: "horizontal",
    sizes: half,
    children: [first, first + 1]
  });
  return isWide
    ? {
        axis: "horizontal",
        sizes: half,
        children: [
          { axis: "vertical", sizes: half, children: [0, pair(1)] },
          { axis: "vertical", sizes: half, children: [3, 4] }
        ]
      }
    : {
        axis: "vertical",
        sizes: [1 / 3, 1 / 3, 1 / 3],
        children: [0, pair(1), pair(3)]
      };
}

/** A layout with a few made-up windows in it, to show what it looks like. */
export function samplePlan(
  layout: Layout,
  options: Options,
  area: Size
): Plan<number> {
  if (layout === "smart") return smartPlan(area.width >= area.height);

  const usual = COUNTS[layout] ?? DEFAULT_COUNT;
  const count = Math.max(
    isLong(area) ? Math.min(usual, MOST_ON_LONG) : usual,
    settingsOf(layout, options).master.includes("count")
      ? options.master.count + 2
      : 0
  );
  return planLayout(layout, {
    windows: [...Array(count).keys()],
    options,
    area
  });
}
