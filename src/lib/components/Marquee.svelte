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

  /** How far along it was when its animations were last taken down. */
  type Place = {
    /** Which way through it's on: even ones go to the end and odd ones back. */
    iteration: number;
    /** How far along the keyframes it is, from 0 at the start to 1 at the end. */
    offset: number;
    /** The overflow and the share of the keyframes each rest took. */
    overflow: number;
    rest: number;
  };
  let place: Place | undefined;

  /**
   * Where the same place is with another overflow: the text stays where it is while
   * it glides, and a rest carries on at the end it's at.
   */
  const offsetFor = (from: Place, overflow: number, rest: number) => {
    if (from.offset <= from.rest) return (from.offset / from.rest) * rest;
    if (from.offset >= 1 - from.rest) {
      return 1 - ((1 - from.offset) / from.rest) * rest;
    }
    const glided = (from.offset - from.rest) / (1 - from.rest * 2);
    const share = Math.min(1, (glided * from.overflow) / overflow);
    return rest + share * (1 - rest * 2);
  };

  /** The share of the time at which `ease-in-out` is this far along. */
  const easedAt = (progress: number) => {
    // `ease-in-out` is cubic-bezier(0.42, 0, 0.58, 1). `t` is the point on the
    // curve at that height, and the result is how far across it is.
    const t = 0.5 - Math.sin(Math.asin(1 - 2 * progress) / 3);
    return 1.26 * t * (1 - t) ** 2 + 1.74 * t ** 2 * (1 - t) + t ** 3;
  };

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
  // shows in full while it rests against that edge. A change of width carries on from
  // the same place.
  $effect(() => {
    if (!box || !text || !isScrolling) {
      place = undefined;
      return;
    }
    const distance = overflow;
    const glide = (distance / SPEED) * 1000;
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
        { translate: `${-distance}px`, offset: 1 - rest },
        { translate: `${-distance}px`, offset: 1 }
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
    if (place) {
      const share = easedAt(offsetFor(place, distance, rest));
      const along = place.iteration % 2 === 0 ? share : 1 - share;
      const time = (place.iteration + along) * duration;
      for (const animation of started) animation.currentTime = time;
    }
    slide.onfinish = () => {
      passing = false;
    };
    animations = started;
    return () => {
      const timing = slide.effect?.getComputedTiming();
      place = {
        iteration: timing?.currentIteration ?? 0,
        offset: timing?.progress ?? 0,
        overflow: distance,
        rest
      };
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
