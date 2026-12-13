<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ClassValue, HTMLButtonAttributes } from "svelte/elements";

  type Props = Omit<HTMLButtonAttributes, "class"> & {
    label: string;
    /** The name of the theme color it uses, like `--icon`. */
    tone: string;
    class?: ClassValue;
    children: Snippet;
  };

  let { label, tone, class: className, children, ...rest }: Props = $props();
</script>

<button
  {...rest}
  class={[
    "bead-button relative flex size-(--bead-size) items-center justify-center rounded-full text-[hsl(var(--tone))]",
    className
  ]}
  style:--tone="var({tone})"
  aria-label={label}
>
  {@render children()}
</button>

<style>
  /* Its icon is sized like the bead, to stay in its middle at any display scale. */
  .bead-button > :global(:is(.lucide-icon, .tabler-icon)) {
    width: var(--bead-icon);
    height: var(--bead-icon);
  }
</style>
