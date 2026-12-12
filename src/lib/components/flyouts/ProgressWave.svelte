<script lang="ts">
  import { motion } from "#lib/state/motion.svelte.ts";

  type Props = {
    /** Where the track is, in seconds. It moves on once a second. */
    position: number;
    /** How long the track is, in seconds. */
    duration: number;
    playing: boolean;
  };

  let { position, duration, playing }: Props = $props();

  // The played part is drawn as y = (1 - e^(a·x))·sin(4x + n) with a < 0, and x
  // counted back from the playhead: flat at the playhead and growing into a steady
  // wave behind it, with n sliding from π to -π so the wave flows away from it.
  /** Pixels per unit of x. One wavelength, 2π/4 units, is about 31px. */
  const PX_PER_UNIT = 20;
  /** How quickly the wave grows out of the flat start. Further below 0 is quicker. */
  const GROWTH = -0.25;
  /** In pixels. */
  const AMPLITUDE = 4;
  /** How long n takes to go from π to -π, in milliseconds. */
  const CYCLE = 1000;
  const HEIGHT = 10;
  const MID = HEIGHT / 2;

  let svg = $state<SVGSVGElement>();
  let wave = $state<SVGPathElement>();
  let track = $state<SVGLineElement>();
  let dot = $state<SVGCircleElement>();

  /**
   * The position and when it arrived, or when the track started again, to move on
   * from it smoothly in between.
   */
  let reading = $derived({ position, playing, at: performance.now() });

  let moving = $derived(playing && !motion.still);

  const draw = (time: number) => {
    if (!svg || !wave || !track || !dot) return;
    const width = svg.clientWidth;
    const elapsed = playing
      ? Math.min(duration, reading.position + (time - reading.at) / 1000)
      : reading.position;
    const played = duration > 0 ? (elapsed / duration) * width : 0;
    const n = moving ? Math.PI - ((time / CYCLE) % 1) * 2 * Math.PI : 0;
    const y = (px: number) => {
      const x = (played - px) / PX_PER_UNIT;
      return MID - AMPLITUDE * (1 - Math.exp(GROWTH * x)) * Math.sin(4 * x + n);
    };

    let path = `M0 ${y(0).toFixed(2)}`;
    for (let px = 1; px < played; px += 1) path += `L${px} ${y(px).toFixed(2)}`;
    if (played > 0) path += `L${played.toFixed(2)} ${y(played).toFixed(2)}`;
    wave.setAttribute("d", path);
    track.setAttribute("x1", String(played));
    track.setAttribute("x2", String(width));
    dot.setAttribute("cx", String(played));
  };

  // Redrawn every frame while it moves, and otherwise only when something changes.
  $effect(() => {
    // Drawing reads what it shows, so this runs again when any of it changes.
    draw(performance.now());
    if (!moving) return;

    let frame = requestAnimationFrame(function loop(time) {
      draw(time);
      frame = requestAnimationFrame(loop);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  });

  $effect(() => {
    if (!svg) return;
    const observer = new ResizeObserver(() => {
      if (!moving) draw(performance.now());
    });
    observer.observe(svg);
    return () => {
      observer.disconnect();
    };
  });
</script>

<svg bind:this={svg} class="wave" height={HEIGHT} aria-hidden="true">
  <line bind:this={track} y1={MID} y2={MID} />
  <path bind:this={wave} />
  <circle bind:this={dot} cy={MID} r="3" />
</svg>

<style>
  .wave {
    width: 100%;
    overflow: visible;
  }

  path,
  line {
    fill: none;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  path {
    stroke: hsl(var(--accent));
  }

  circle {
    fill: hsl(var(--accent));
  }

  line {
    stroke: var(--surface-3);
  }
</style>
