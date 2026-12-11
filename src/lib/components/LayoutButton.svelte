<script lang="ts">
  import { tilingLayouts } from "#lib/config_schema.ts";
  import { latestMonitors } from "#lib/state/autotiler.svelte.ts";
  import { isOpenHere, opensFlyout } from "#lib/state/flyouts.svelte.ts";
  import { providers } from "#lib/state/providers.svelte.ts";
  import {
    flyoutPlace,
    layoutAt,
    pickLayout,
    resetWindows,
    type Place
  } from "#lib/state/tiling.svelte.ts";
  import { boxesOf, layoutNames, planOf } from "#lib/tiling/layouts.ts";
  import { samplePlan } from "#lib/tiling/samples.ts";
  import { Tree } from "#lib/tiling/tree.ts";
  import { scrollSteps } from "#lib/utils/scroll.ts";
  import TilingMap from "./TilingMap.svelte";

  /** How much the windows without focus stand out. */
  const UNFOCUSED = 0.45;

  let monitors = $derived(
    latestMonitors() ?? providers.glazewm?.allMonitors ?? []
  );
  let index = $derived(
    monitors.findIndex(({ id }) => id === providers.glazewm?.currentMonitor.id)
  );
  let monitor = $derived(monitors[index]);
  let workspace = $derived(
    monitor?.children.find(({ isDisplayed }) => isDisplayed)
  );
  let place = $derived<Place | null>(
    monitor && workspace
      ? {
          id: workspace.id,
          name: workspace.name,
          label: workspace.displayName || `Workspace ${workspace.name}`,
          monitor: {
            width: monitor.width,
            height: monitor.height,
            number: index + 1
          }
        }
      : null
  );
  let current = $derived(place && layoutAt(place));
  let isOff = $derived(current?.layout === "off");
  /** The monitor's width for each pixel of its height. */
  let ratio = $derived(
    place ? place.monitor.width / place.monitor.height : 16 / 9
  );
  let isTall = $derived(ratio < 1);

  let tree = $derived(workspace && Tree.from(workspace));
  let windows = $derived(tree ? boxesOf(planOf(tree.root)) : []);
  /** An empty workspace shows what its layout looks like. */
  let sample = $derived(
    place && current && current.layout !== "off"
      ? boxesOf(samplePlan(current.layout, current.options, place.monitor))
      : []
  );

  const reset = () => {
    if (place) resetWindows(place);
  };

  const switchLayout = scrollSteps((step) => {
    const layout = current?.layout;
    if (!place || !layout || layout === "off") return;
    const count = tilingLayouts.length;
    const next = tilingLayouts.indexOf(layout) + step;
    pickLayout(place, tilingLayouts[(next + count) % count] ?? layout);
  });

  $effect(() => {
    if (isOpenHere("tiling")) flyoutPlace.value = place;
  });
</script>

<button
  class={["layout", isOff && "off", isTall && "tall"]}
  aria-label={current
    ? `Layout: ${current.layout === "off" ? "off" : layoutNames[current.layout]}`
    : "Layout"}
  onwheel={(event) => {
    event.preventDefault();
    switchLayout(event);
  }}
  {@attach opensFlyout("tiling", reset)}
>
  <span class={["map", windows.length === 1 && "single"]} style:--ratio={ratio}>
    <span class="windows">
      {#if windows.length > 0}
        <TilingMap
          boxes={windows}
          color={() => "currentColor"}
          opacity={(id: string) => (id === tree?.focused?.id ? 1 : UNFOCUSED)}
        />
      {:else}
        <TilingMap
          boxes={sample}
          color={() => "currentColor"}
          opacity={() => UNFOCUSED}
        />
      {/if}
    </span>
  </span>
</button>

<style>
  .layout {
    display: grid;
    width: 2.9rem;
    height: 2.1rem;
    margin-inline: 0.15rem;
    place-items: center;
    border-radius: var(--control-radius);
    color: hsl(var(--tiling-direction));
    transition:
      background-color var(--transition-duration) var(--spring-out),
      color var(--transition-duration) var(--spring-out),
      scale var(--time-soft) var(--spring-soft);
  }

  .layout.tall {
    width: 1.9rem;
  }

  .layout.off {
    color: var(--dim);
  }

  .layout:hover {
    background: var(--surface-2);
  }

  .layout:active {
    scale: 0.88;
  }

  /* Sized for a single window to have the monitor's shape, with the outline around it. The
     gaps go around the outside too, which is why it's a little bigger than it looks. */
  .map {
    --map-gap: 1px;
    --map-radius: 0.2rem;
    --outline: 0.22rem;
    --around: calc(2 * (var(--outline) + var(--map-gap)));

    position: relative;
    width: 2.2rem;
    height: calc((2.2rem - var(--around)) / var(--ratio) + var(--around));
  }

  .tall .map {
    width: calc((1.8rem - var(--around)) * var(--ratio) + var(--around));
    height: 1.8rem;
  }

  .windows {
    position: absolute;
    inset: 0;
    transition: inset var(--time-soft) var(--spring-soft);
  }

  /* A window that has the workspace to itself leaves room for the outline, and windows
     take up that room once there's more than one. */
  .single .windows {
    inset: var(--outline);
  }

  .map::before {
    content: "";
    position: absolute;
    inset: 1px;
    border: 0.11rem solid;
    border-radius: 0.28rem;
    opacity: 0;
    scale: 1.15;
    transition:
      opacity var(--transition-duration) var(--spring-out),
      scale var(--time-soft) var(--spring-soft);
  }

  .map.single::before {
    opacity: 0.45;
    scale: 1;
  }
</style>
