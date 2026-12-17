<script lang="ts">
  import { config } from "#lib/state/config.svelte.ts";
  import { motion } from "#lib/state/motion.svelte.ts";
  import type { Snippet } from "svelte";
  import type { ClassValue } from "svelte/elements";

  type Props = {
    class?: ClassValue;
    children: Snippet;
    /** Whether it keeps scrolling back and forth, rather than only once. */
    scroll?: boolean;
  };

  let { class: className, children, scroll = true }: Props = $props();

  /** How fast it scrolls, in pixels per second. */
  const SPEED = 30;
  /** How long it rests at each end, in milliseconds. */
  const REST = 1500;
  /** How wide the fade is at an edge where text is hidden. */
  const FADE = "0.75rem";

  let box = $state<HTMLElement>();
  let text = $state<HTMLElement>();
  /** How much wider the text is than the room it has, in pixels. */
  let overflow = $state(0);

  $effect(() => {
    if (!box || !text) return;
    const measure = () => {
      if (!box || !text) return;
      overflow = Math.max(0, text.offsetWidth - box.clientWidth);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(text);
    return () => {
      observer.disconnect();
    };
  });

  let isCut = $derived(overflow > 1);
  let keepsGoing = $derived(scroll && !motion.still);
  /**
   * Whether it's on its way through, until it's next back at the start. It goes
   * through once when it appears, so a parent that wants a pass for new content
   * wraps it in a `{#key}`.
   */
  let passing = $state(true);
  let isScrolling = $derived(
    isCut && passing && config.performance.animations !== "none"
  );
  let animations = $state.raw<Animation[]>([]);

  // Goes through for as long as it's told to keep going.
  $effect(() => {
    if (keepsGoing) passing = true;
  });

  // Told to stop, it finishes the pass it's on and comes to rest at the start.
  $effect(() => {
    for (const animation of animations) {
      if (keepsGoing) {
        animation.effect?.updateTiming({ iterations: Infinity });
      } else {
        // Even iterations go towards the end and odd ones come back.
        const current = animation.effect?.getComputedTiming().currentIteration;
        const iteration = current ?? 0;
        animation.effect?.updateTiming({
          iterations: iteration % 2 === 0 ? iteration + 2 : iteration + 1
        });
      }
    }
  });

  // Glides to the end, rests, and glides back, resting at the start before each pass.
  // The edges fade only where text is hidden past them, so each end of the text
  // shows in full while it rests against that edge.
  $effect(() => {
    if (!box || !text || !isScrolling) return;
    const glide = (overflow / SPEED) * 1000;
    const duration = glide + REST * 2;
    const rest = REST / duration;
    // How long the fades take to come in and go, as a share of the glide.
    const ramp = (1 - rest * 2) * 0.15;
    const options: KeyframeAnimationOptions = {
      duration,
      iterations: Infinity,
      direction: "alternate",
      easing: "ease-in-out"
    };
    const slide = text.animate(
      [
        { translate: "0", offset: 0 },
        { translate: "0", offset: rest },
        { translate: `${-overflow}px`, offset: 1 - rest },
        { translate: `${-overflow}px`, offset: 1 }
      ],
      options
    );
    const fade = box.animate(
      [
        { "--fade-start": "0px", "--fade-end": FADE, offset: 0 },
        { "--fade-start": "0px", "--fade-end": FADE, offset: rest },
        { "--fade-start": FADE, "--fade-end": FADE, offset: rest + ramp },
        { "--fade-start": FADE, "--fade-end": FADE, offset: 1 - rest - ramp },
        { "--fade-start": FADE, "--fade-end": "0px", offset: 1 - rest },
        { "--fade-start": FADE, "--fade-end": "0px", offset: 1 }
      ],
      options
    );
    const started = [slide, fade];
    slide.onfinish = () => {
      passing = false;
    };
    animations = started;
    return () => {
      for (const animation of started) animation.cancel();
      animations = [];
    };
  });
</script>

<span bind:this={box} class={["marquee", isCut && "cut", className]}>
  <span bind:this={text} class="text">{@render children()}</span>
</span>

<style>
  .marquee {
    display: block;
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
    white-space: nowrap;
  }

  .text {
    display: inline-block;
  }

  /* Registered so that they animate smoothly instead of jumping. */
  @property --fade-start {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
  }

  @property --fade-end {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
  }

  /* Fades out at each edge that has text hidden past it. */
  .cut {
    --fade-end: 0.75rem;
    mask-image: linear-gradient(
      to right,
      transparent,
      #000 var(--fade-start),
      #000 calc(100% - var(--fade-end)),
      transparent
    );
  }
</style>
