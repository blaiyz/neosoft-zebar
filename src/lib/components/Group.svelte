<script lang="ts">
  import type { AttachmentDirection } from "#lib/config_schema.ts";
  import { config } from "#lib/state/config.svelte.ts";
  import { melt } from "#lib/state/flyouts.svelte.ts";
  import {
    fadeGroup,
    isFaded,
    type FadeSection
  } from "#lib/state/hover_fade.svelte.ts";
  import { layout } from "#lib/state/layout.svelte.ts";
  import { motion } from "#lib/state/motion.svelte.ts";
  import type { Snippet } from "svelte";
  import { cubicOut } from "svelte/easing";
  import type { ClassValue } from "svelte/elements";

  type Props = {
    children: Snippet;
    class?: ClassValue;
    /** The part of the bar it belongs to, which it fades with under the pointer. */
    section: FadeSection;
    innerClass?: ClassValue;
    leftCurve?: boolean;
    rightCurve?: boolean;
    /**
     * The side on which it reaches a pixel into the group next to it, so that no gap
     * shows between them.
     */
    overlap?: "left" | "right" | undefined;
  };

  let {
    children,
    class: className,
    section,
    innerClass,
    leftCurve = true,
    rightCurve = true,
    overlap
  }: Props = $props();

  const curve = (
    left: boolean,
    right: boolean,
    direction: AttachmentDirection
  ) => {
    switch (direction) {
      case "bottom":
        if (left && right) return "rounded-t-base";
        if (left) return "rounded-tl-base";
        if (right) return "rounded-tr-base";
        return "";
      case "top":
        if (left && right) return "rounded-b-base";
        if (left) return "rounded-bl-base";
        if (right) return "rounded-br-base";
        return "";
      case "floating":
        if (left && right) return "rounded-base";
        if (left) return "rounded-l-base";
        if (right) return "rounded-r-base";
        return "";
    }
  };

  let direction = $derived(config.bar.direction);
  let rounding = $derived(curve(leftCurve, rightCurve, direction));

  // Fading under the pointer goes through `filter`, as the transition that brings
  // the group in and out has `opacity` to itself. Faded groups that overlap would
  // both draw the pixel they share, which would show as a line, so this one leaves
  // it to its neighbour until it's solid again.
  let faded = $derived(isFaded(section));

  let element = $state<HTMLElement>();
  // A flyout can grow out of several groups that touch, and each end is its own.
  let meltLeft = $derived(
    element && melt.leftGroup === element ? melt.left : null
  );
  let meltRight = $derived(
    element && melt.rightGroup === element ? melt.right : null
  );

  /**
   * A group comes and goes with what's in it, so it opens and closes its width
   * around what it holds, as each section does inside it. The width it opens to is
   * measured on each frame, as what it holds can still be opening.
   */
  const reveal = (node: HTMLElement) => ({
    duration: layout.ready ? motion.duration : 0,
    easing: cubicOut,
    tick: (t: number) => {
      node.style.width = "";
      node.style.opacity = "";
      if (t === 1) return;
      node.style.width = `${t * node.getBoundingClientRect().width}px`;
      node.style.opacity = String(t);
    }
  });
</script>

<div
  bind:this={element}
  data-bar-group
  {@attach fadeGroup(section)}
  transition:reveal|global
  style:filter={faded ? `opacity(${config.bar.hoverOpacity / 100})` : undefined}
  class={[
    "shape relative flex h-full items-center border-zb-border bg-zb-base",
    direction,
    rounding,
    meltLeft && meltLeft !== "flare" && "square-left",
    meltRight && meltRight !== "flare" && "square-right",
    overlap === "left" && "reach-left -translate-x-px",
    overlap === "right" && "reach-right translate-x-px",
    overlap && faded && "trimmed",
    className
  ]}
>
  {#if leftCurve && direction !== "floating"}
    <div
      class={[
        "absolute",
        direction === "bottom"
          ? "bottom-0 rounded-br-base"
          : "top-0 rounded-tr-base",
        "-left-[calc(var(--radius)*2)] h-radius w-[calc(var(--radius)*2)] bg-transparent shadow-inverted-l"
      ]}
    ></div>
  {/if}
  <div class={["z-10 overflow-hidden", rounding, "py-1", innerClass]}>
    {@render children()}
  </div>
  {#if rightCurve && direction !== "floating"}
    <div
      class={[
        "absolute",
        direction === "bottom"
          ? "bottom-0 rounded-bl-base"
          : "top-0 rounded-tl-base",
        "-right-[calc(var(--radius)*2)] h-radius w-[calc(var(--radius)*2)] bg-transparent shadow-inverted-r"
      ]}
    ></div>
  {/if}
  {#if direction !== "floating"}
    <span class={["fillet left", direction]} class:on={meltLeft === "overhang"}
    ></span>
    <span
      class={["fillet right", direction]}
      class:on={meltRight === "overhang"}
    ></span>
  {/if}
</div>

<style>
  .shape {
    transition-property: border-radius, filter, clip-path;
    transition-duration: var(--time-soft), var(--fade-time, 0ms), 0s;
    transition-timing-function: var(--spring-soft), ease-out, linear;
    /* The pixel it shares comes back once the fade back in has finished. */
    transition-delay: 0s, 0s, var(--fade-time, 0ms);
  }

  .shape.trimmed {
    transition-delay: 0s;
  }

  /* Clipping only the shared pixel, and nothing that reaches outside the group. */
  .reach-left,
  .reach-right {
    clip-path: inset(-100vmax);
  }

  .reach-left.trimmed {
    clip-path: inset(-100vmax -100vmax -100vmax 1px);
  }

  .reach-right.trimmed {
    clip-path: inset(-100vmax 1px -100vmax -100vmax);
  }

  .bottom.square-left {
    border-top-left-radius: 0;
  }

  .bottom.square-right {
    border-top-right-radius: 0;
  }

  .top.square-left {
    border-bottom-left-radius: 0;
  }

  .top.square-right {
    border-bottom-right-radius: 0;
  }

  /* Where a wider flyout's underside meets the side of this group. */
  .fillet {
    --fill: hsl(var(--bg));
    position: absolute;
    width: var(--radius);
    height: var(--radius);
    pointer-events: none;
    scale: 0;
    transition: scale var(--time-exit) var(--spring-out);
  }

  .fillet.on {
    scale: 1;
    transition: scale var(--time-soft) var(--spring-melt);
  }

  .fillet.left {
    right: 100%;
  }

  .fillet.right {
    left: 100%;
  }

  .fillet.bottom {
    top: 0;
  }

  .fillet.top {
    bottom: 0;
  }

  .fillet.left.bottom {
    transform-origin: 100% 0;
    background: radial-gradient(
      circle at 0 100%,
      transparent calc(var(--radius) - 0.5px),
      var(--fill) var(--radius)
    );
  }

  .fillet.right.bottom {
    transform-origin: 0 0;
    background: radial-gradient(
      circle at 100% 100%,
      transparent calc(var(--radius) - 0.5px),
      var(--fill) var(--radius)
    );
  }

  .fillet.left.top {
    transform-origin: 100% 100%;
    background: radial-gradient(
      circle at 0 0,
      transparent calc(var(--radius) - 0.5px),
      var(--fill) var(--radius)
    );
  }

  .fillet.right.top {
    transform-origin: 0 100%;
    background: radial-gradient(
      circle at 100% 0,
      transparent calc(var(--radius) - 0.5px),
      var(--fill) var(--radius)
    );
  }
</style>
