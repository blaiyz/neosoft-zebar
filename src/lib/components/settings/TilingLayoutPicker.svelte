<script lang="ts">
  import { tilingLayouts } from "#lib/config_schema.ts";
  import { config, updateSetting } from "#lib/state/config.svelte.ts";
  import { layoutNames, withException } from "#lib/tiling/layouts.ts";
  import TilingPreview from "../TilingPreview.svelte";

  let { options } = $derived(withException(config.tiling));
</script>

<div
  class="grid grid-cols-4 gap-2"
  role="radiogroup"
  aria-label="Default layout"
>
  {#each tilingLayouts as layout (layout)}
    {@const isOn = layout === config.tiling.layout}
    <button
      class={["tile", isOn && "on"]}
      role="radio"
      aria-checked={isOn}
      onclick={() => updateSetting("tiling.layout", layout)}
    >
      <span class="scene">
        <TilingPreview {layout} {options} />
      </span>
      {layoutNames[layout]}
    </button>
  {/each}
</div>

<style>
  .tile {
    overflow: hidden;
    padding-bottom: 0.5rem;
    border-radius: var(--control-radius);
    background: var(--surface-1);
    font-size: 0.93rem;
    font-weight: 600;
    outline: 0.125rem solid transparent;
    outline-offset: -0.125rem;
    transition:
      background-color var(--transition-duration) var(--spring-out),
      outline-color var(--transition-duration) var(--spring-out),
      scale var(--time-soft) var(--spring-soft);
  }

  .tile:hover {
    background: var(--surface-2);
  }

  .tile:active {
    scale: 0.98;
  }

  .tile.on {
    outline-color: hsl(var(--tone));
  }

  .scene {
    display: grid;
    height: 5.8rem;
    margin-bottom: 0.5rem;
    padding-block: 0.8rem;
    place-items: center;
    background: var(--surface-2);
    transition: background-color var(--transition-duration) var(--spring-out);
  }

  .on .scene {
    background: color-mix(in srgb, hsl(var(--tone)) 20%, hsl(var(--bg)));
  }
</style>
