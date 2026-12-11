<script lang="ts">
  import {
    boxesOf,
    type Layout,
    type Options,
    type Size
  } from "#lib/tiling/layouts.ts";
  import { samplePlan } from "#lib/tiling/samples.ts";
  import TilingMap from "./TilingMap.svelte";

  type Props = {
    layout: Layout;
    options: Options;
    /** The shape of the monitor. */
    area?: Size;
  };

  const WIDE = { width: 1920, height: 1080 };

  let { layout, options, area = WIDE }: Props = $props();

  /** In an order that keeps colors that are close in some themes apart. */
  const COLORS = ["--ws-4", "--ws-2", "--ws-5", "--ws-1", "--ws-3"];
</script>

<div
  class="h-full"
  style:aspect-ratio="{area.width} / {area.height}"
  aria-hidden="true"
>
  <TilingMap
    boxes={boxesOf(samplePlan(layout, options, area))}
    color={(window: number) =>
      `hsl(var(${COLORS[window % COLORS.length] ?? ""}))`}
  />
</div>
