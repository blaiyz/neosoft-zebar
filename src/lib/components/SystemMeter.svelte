<script lang="ts">
  import { opensFlyout } from "#lib/state/flyouts.svelte.ts";
  import type { Snippet } from "svelte";
  import type { ClassValue } from "svelte/elements";
  import Meter from "./Meter.svelte";

  /** A reading of this PC on the bar, which opens the System flyout. */
  type Props = {
    percent: number;
    /** Colors the ring and the icon, through `stroke-*` and `text-*`. */
    class: ClassValue;
    /** The icon inside the ring. */
    children: Snippet;
  };

  let { percent, class: className, children }: Props = $props();
</script>

<button
  class="block"
  aria-label="System details"
  {@attach opensFlyout("system")}
>
  <Meter class={["h-8", className]} {percent}>
    {@render children()}
  </Meter>
</button>
