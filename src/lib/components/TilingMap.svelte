<script lang="ts" generics="T extends string | number">
  import type { Box } from "#lib/tiling/layouts.ts";

  type Props = {
    boxes: Box<T>[];
    color: (window: T) => string;
    opacity?: (window: T) => number;
  };

  let { boxes, color, opacity = () => 1 }: Props = $props();

  // What was drawn last, which nothing has to react to.
  let before: Box<T>[] = [];

  /** The box that had the middle of this one in it, which is the one it was split from. */
  const splitFrom = ({ x, y, width, height }: Box<T>) =>
    before.find(
      (box) =>
        x + width / 2 >= box.x &&
        x + width / 2 <= box.x + box.width &&
        y + height / 2 >= box.y &&
        y + height / 2 <= box.y + box.height
    );

  let drawn = $derived.by(() => {
    // With none of them left, these are the windows of another workspace.
    const isSame = boxes.some(({ window }) =>
      before.some((box) => box.window === window)
    );
    const next = boxes
      .map((box) => ({ ...box, from: isSame ? splitFrom(box) : undefined }))
      // Moving an element to another place in the page would cut off its transition.
      .sort((a, b) => (a.window < b.window ? -1 : 1));
    before = boxes;
    return next;
  });

  const percent = (share: number) => `${(share * 100).toFixed(2)}%`;
</script>

<!-- A window stays the same element, so it glides to its new place. A new one comes out
     of the one it was split from. -->
<div class="map">
  {#each drawn as { window, from, ...box } (window)}
    {@const start = from ?? box}
    <span
      class={["window", from && "split"]}
      style:--color={color(window)}
      style:--opacity={opacity(window)}
      style:--x={percent(box.x)}
      style:--y={percent(box.y)}
      style:--width={percent(box.width)}
      style:--height={percent(box.height)}
      style:--from-x={percent(start.x)}
      style:--from-y={percent(start.y)}
      style:--from-width={percent(start.width)}
      style:--from-height={percent(start.height)}
    ></span>
  {/each}
</div>

<style>
  .map {
    position: relative;
    width: 100%;
    height: 100%;
  }

  /* The border is the gap, which keeps the sizes simple shares of the whole. */
  .window {
    position: absolute;
    left: var(--x);
    top: var(--y);
    width: var(--width);
    height: var(--height);
    border: var(--map-gap, 0.1rem) solid transparent;
    border-radius: var(--map-radius, 0.35rem);
    background: var(--color) padding-box;
    opacity: var(--opacity);
    transition:
      left var(--time-soft) var(--spring-soft),
      top var(--time-soft) var(--spring-soft),
      width var(--time-soft) var(--spring-soft),
      height var(--time-soft) var(--spring-soft),
      scale var(--time-soft) var(--spring-soft),
      opacity var(--transition-duration) var(--spring-out),
      background-color var(--transition-duration) var(--spring-out);
  }

  /* An inline style would win over these, which is why the place is in variables. */
  @starting-style {
    .window {
      opacity: 0;
      scale: 0.4;
    }

    .window.split {
      left: var(--from-x);
      top: var(--from-y);
      width: var(--from-width);
      height: var(--from-height);
      opacity: var(--opacity);
      scale: 1;
    }
  }
</style>
