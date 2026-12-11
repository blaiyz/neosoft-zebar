<script lang="ts">
  import type { Snippet } from "svelte";

  /** Content that opens and closes downwards, pushing what's below it. */
  let { isOpen, children }: { isOpen: boolean; children: Snippet } = $props();
</script>

<div class={["drawer", isOpen && "open"]} inert={!isOpen}>
  <div class="overflow-hidden">
    {@render children()}
  </div>
</div>

<style>
  /* A row of a grid can go between nothing and the height of what's in it. */
  .drawer {
    display: grid;
    grid-template-rows: 0fr;
    transition: grid-template-rows var(--time-soft) var(--spring-out);
  }

  .drawer.open {
    grid-template-rows: 1fr;
  }
</style>
