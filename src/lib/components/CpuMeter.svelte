<script lang="ts">
  import { config } from "#lib/state/config.svelte.ts";
  import { providers } from "#lib/state/providers.svelte.ts";
  import Cpu from "@lucide/svelte/icons/cpu";
  import SystemMeter from "./SystemMeter.svelte";

  let usage = $derived(Math.round(providers.cpu?.usage ?? 0));
</script>

<SystemMeter
  class={usage >= config.cpu.highUsage
    ? "stroke-zb-cpu-high-usage text-zb-cpu-high-usage"
    : "stroke-zb-cpu text-zb-cpu"}
  percent={usage}
>
  <Cpu />
</SystemMeter>
