<script lang="ts">
  import { config } from "#lib/state/config.svelte.ts";
  import { providers } from "#lib/state/providers.svelte.ts";
  import MemoryStick from "@lucide/svelte/icons/memory-stick";
  import SystemMeter from "./SystemMeter.svelte";

  let usage = $derived(Math.round(providers.memory?.usage ?? 0));
</script>

<SystemMeter
  class={usage >= config.memory.highUsage
    ? "stroke-zb-memory-high-usage text-zb-memory-high-usage"
    : "stroke-zb-memory text-zb-memory"}
  percent={usage}
>
  <MemoryStick />
</SystemMeter>
