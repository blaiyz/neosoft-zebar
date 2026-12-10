<script lang="ts">
  import {
    boxesOf,
    planLayout,
    type Layout,
    type Options,
    type Plan,
    type Size
  } from "#lib/tiling/layouts.ts";

  type Props = {
    layout: Layout;
    options: Options;
    /** The shape of the monitor. */
    area?: Size;
  };

  const WIDE = { width: 1920, height: 1080 };

  let { layout, options, area = WIDE }: Props = $props();

  /** How many windows show a layout best, where it isn't `DEFAULT_COUNT`. */
  const COUNTS: Partial<Record<Layout, number>> = {
    columns: 3,
    rows: 3,
    grid: 4,
    master: 4
  };
  const DEFAULT_COUNT = 5;

  /** In an order that keeps colors that are close in some themes apart. */
  const COLORS = ["--ws-4", "--ws-2", "--ws-5", "--ws-1", "--ws-3"];

  let isWide = $derived(area.width >= area.height);

  /** Smart split has no shape of its own, so this is only one it can end up in. */
  const smartPlan = (): Plan<number> => {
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
  };

  let count = $derived(
    Math.max(
      COUNTS[layout] ?? DEFAULT_COUNT,
      layout === "master" || layout === "center" ? options.master.count + 2 : 0
    )
  );
  // Sorted, so that a window stays the same element and glides to its new place.
  let boxes = $derived(
    boxesOf(
      layout === "smart"
        ? smartPlan()
        : planLayout(layout, {
            windows: [...Array(count).keys()],
            options,
            area
          })
    ).sort((a, b) => a.window - b.window)
  );

  const percent = (share: number) => `${(share * 100).toFixed(2)}%`;
</script>

<div
  class="preview"
  style:aspect-ratio="{area.width} / {area.height}"
  aria-hidden="true"
>
  {#each boxes as { window, x, y, width, height } (window)}
    <span
      class="window"
      style:--color="hsl(var({COLORS[window % COLORS.length]}))"
      style:left={percent(x)}
      style:top={percent(y)}
      style:width={percent(width)}
      style:height={percent(height)}
    ></span>
  {/each}
</div>

<style>
  .preview {
    position: relative;
    height: 100%;
  }

  /* The border is the gap, which keeps the sizes simple shares of the whole. */
  .window {
    position: absolute;
    border: 0.1rem solid transparent;
    border-radius: 0.35rem;
    background: var(--color) padding-box;
    transition:
      left var(--time-soft) var(--spring-soft),
      top var(--time-soft) var(--spring-soft),
      width var(--time-soft) var(--spring-soft),
      height var(--time-soft) var(--spring-soft);
  }
</style>
