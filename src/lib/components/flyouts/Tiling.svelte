<script lang="ts">
  import { masterSizes, tilingLayouts } from "#lib/config_schema.ts";
  import { closeFlyout } from "#lib/state/flyouts.svelte.ts";
  import { openSettings } from "#lib/state/settings_window.svelte.ts";
  import {
    changeLayout,
    flyoutPlace,
    hasOwnLayout,
    layoutAt,
    pickLayout,
    resetWindows,
    setAutoTiling,
    useDefaultLayout
  } from "#lib/state/tiling.svelte.ts";
  import { layoutNames, type Layout } from "#lib/tiling/layouts.ts";
  import SlidersHorizontal from "@lucide/svelte/icons/sliders-horizontal";
  import Slider from "../Slider.svelte";
  import TilingPreview from "../TilingPreview.svelte";
  import Toggle from "../Toggle.svelte";

  let place = $derived(flyoutPlace.value);
  let hovered = $state<Layout | null>(null);

  const showSettings = () => {
    closeFlyout();
    openSettings("tiling").catch((error: unknown) => {
      console.error("Error opening the settings:", error);
    });
  };
</script>

{#if place}
  {@const { layout, options } = layoutAt(place)}
  {@const named = hovered ?? layout}
  {@const hasMaster = layout === "master" || layout === "center"}
  <div class="flex items-baseline justify-between gap-3 px-1">
    <h2 class="flex-none text-lg font-bold">
      {named === "off" ? "Off" : layoutNames[named]}
    </h2>
    <span class="truncate text-sm text-zb-dim">{place.label}</span>
  </div>

  <div>
    <div
      class="grid grid-cols-4 gap-2"
      role="radiogroup"
      aria-label="Layout of this workspace"
    >
      {#each tilingLayouts as choice (choice)}
        <button
          class={["tile", choice === layout && "on"]}
          role="radio"
          aria-checked={choice === layout}
          aria-label={layoutNames[choice]}
          onclick={() => {
            pickLayout(place, choice);
          }}
          onpointerenter={() => (hovered = choice)}
          onpointerleave={() => (hovered = null)}
        >
          <TilingPreview layout={choice} {options} area={place.monitor} />
        </button>
      {/each}
    </div>
    <div class={["drawer", hasMaster && "open"]} inert={!hasMaster}>
      <div class="overflow-hidden">
        <div class="px-1 pt-3">
          <p>Master size</p>
          <Slider
            label="Master size"
            value={options.master.size}
            {...masterSizes}
            wheel={false}
            onchange={() => {}}
            onrelease={(size: number) => {
              changeLayout(place, { master: { size } });
            }}
          />
        </div>
      </div>
    </div>
  </div>

  <div class="flex items-center justify-between px-1">
    Auto tiling
    <Toggle
      label="Auto tiling on this workspace"
      checked={layout !== "off"}
      onchange={(isOn: boolean) => {
        setAutoTiling(place, isOn);
      }}
    />
  </div>

  <div class="grid grid-cols-[1fr_1fr_auto] gap-2">
    <button
      class="action"
      disabled={layout === "off" || layout === "smart"}
      onclick={() => {
        resetWindows(place);
      }}
    >
      Reset windows
    </button>
    <button
      class="action"
      disabled={!hasOwnLayout(place)}
      onclick={() => useDefaultLayout(place)}
    >
      Use default
    </button>
    <button
      class="action settings"
      aria-label="Tiling settings"
      onclick={showSettings}
    >
      <SlidersHorizontal />
    </button>
  </div>
{/if}

<style>
  .tile {
    display: grid;
    height: 3.5rem;
    padding-block: 0.65rem;
    place-items: center;
    border-radius: var(--control-radius);
    background: var(--surface-1);
    outline: 0.14rem solid transparent;
    outline-offset: -0.14rem;
    transition:
      background-color var(--transition-duration) var(--spring-out),
      outline-color var(--transition-duration) var(--spring-out),
      scale var(--time-soft) var(--spring-soft);
  }

  .tile:hover {
    background: var(--surface-2);
  }

  .tile:active {
    scale: 0.96;
  }

  .tile.on,
  .tile:focus-visible {
    outline-color: hsl(var(--accent));
  }

  .tile.on {
    background: color-mix(in srgb, hsl(var(--accent)) 20%, hsl(var(--bg)));
  }

  /* A row of a grid can go between nothing and the height of what's in it. */
  .drawer {
    display: grid;
    grid-template-rows: 0fr;
    transition: grid-template-rows var(--time-soft) var(--spring-out);
  }

  .drawer.open {
    grid-template-rows: 1fr;
  }

  .action {
    display: grid;
    height: 2.6rem;
    place-items: center;
    border-radius: var(--control-radius);
    background: var(--surface-2);
    font-size: 0.93rem;
    font-weight: 600;
    white-space: nowrap;
    transition:
      background-color var(--transition-duration) var(--spring-out),
      opacity var(--transition-duration) var(--spring-out),
      scale var(--time-soft) var(--spring-soft);
  }

  .action.settings {
    width: 2.6rem;
    font-size: 1.15rem;
  }

  .action:hover {
    background: var(--surface-3);
  }

  .action:active {
    scale: 0.95;
  }

  .action:disabled {
    background: var(--surface-2);
    cursor: default;
    opacity: 0.45;
    scale: none;
  }
</style>
