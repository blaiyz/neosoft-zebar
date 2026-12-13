<script lang="ts">
  import type { MediaStyle } from "#lib/config_schema.ts";
  import type { PartId } from "#lib/sections.ts";
  import { layout, partTarget, remToPx } from "#lib/state/layout.svelte.ts";
  import { secondsToHms } from "#lib/utils/format.ts";
  import Pause from "@lucide/svelte/icons/pause";
  import Play from "@lucide/svelte/icons/play";
  import SkipBack from "@lucide/svelte/icons/skip-back";
  import SkipForward from "@lucide/svelte/icons/skip-forward";
  import type { Icon } from "@tabler/icons-svelte";
  import { untrack } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { MediaSession } from "zebar";
  import BeadButton from "./BeadButton.svelte";
  import BeadPill from "./BeadPill.svelte";
  import Collapsible from "./Collapsible.svelte";
  import Marquee from "./Marquee.svelte";
  import Meter from "./Meter.svelte";
  import Reveal from "./Reveal.svelte";

  type Props = {
    style: MediaStyle;
    session: Pick<MediaSession, "title" | "position" | "endTime" | "isPlaying">;
    /** Whether the buttons for the other tracks show. */
    skips?: boolean;
    /** The part of the bar the title is, for it to give way when room runs out. */
    part?: PartId;
    /** Shows what a pointer over it would, for a preview that can't be pointed at. */
    peek?: boolean;
    /** The icon of the app that's playing, shown before the title. */
    icon?: Icon | undefined;
    /** What clicking the title opens, instead of playing and pausing. */
    opens?: Attachment<HTMLElement> | undefined;
    /** Whether bars that move while it plays show before the title. */
    equalizer?: boolean;
    onprevious?: () => void;
    ontoggle?: () => void;
    onnext?: () => void;
  };

  let {
    style,
    session,
    skips = true,
    part,
    peek = false,
    icon: AppIcon,
    opens,
    equalizer = false,
    onprevious,
    ontoggle,
    onnext
  }: Props = $props();

  /** The range of the title's width and the space around it, in rem. */
  const TITLE_MIN = 6;
  const TITLE_MAX = 15;
  const TITLE_PADDING = 1;
  /** How wide each button that comes out on hover is, in rem. */
  const BUTTON_WIDTH = 1.75;
  const BARS = 5;

  // What the text would like to be, which invisible copies of it report. It's the
  // title or the time, whichever is wider, as the two swap places on hover.
  let textWidth = $state(0);
  let titleWidth = $state(0);
  let timeWidth = $state(0);
  let rem = $state(16);
  let titleLimit = $derived(part ? partTarget(part) : undefined);
  let hovered = $state(false);
  let titleHovered = $state(false);
  // The title shows the time instead under the pointer, or anywhere over it when
  // `modern`.
  let timeShown = $derived(
    titleHovered || peek || (style === "modern" && hovered)
  );
  // Only kept up to date while it shows, so that it isn't laid out every second
  // unseen. It keeps its last value while it hides.
  let timePosition = $state(untrack(() => session.position));
  $effect.pre(() => {
    if (timeShown) timePosition = session.position;
  });

  let progress = $derived(
    session.endTime > 0
      ? Math.min(100, Math.round((session.position / session.endTime) * 100))
      : 0
  );

  // Buttons that come out on hover: back and next when `tucked`, and play as well
  // when `modern`. Room for them is kept beside the title, which keeps the bar from
  // changing width on every pass of the pointer.
  let hiddenButtons = $derived(
    style === "tucked" ? 2 : style === "modern" ? (skips ? 3 : 1) : 0
  );
  let tuckedRoom = $derived(hiddenButtons * BUTTON_WIDTH * rem);
  let narrowest = $derived(
    Math.max(TITLE_MIN * rem, timeWidth + TITLE_PADDING * rem) + tuckedRoom
  );
  let widest = $derived(
    Math.max(
      narrowest,
      Math.min(textWidth + TITLE_PADDING * rem, TITLE_MAX * rem) + tuckedRoom
    )
  );
  let width = $derived(titleLimit || widest);

  // With no title showing, there's no room to take.
  let untucked = $derived(
    (style === "modern" || (style === "tucked" && skips)) &&
      (hovered || peek) &&
      width > 0
  );
  let shownWidth = $derived(untucked ? width - tuckedRoom : width);

  // A title that fits once the area has finished changing size isn't cut short
  // with an ellipsis on the way there, and fades out at the edge instead.
  let fits = $derived(titleWidth + TITLE_PADDING * rem <= shownWidth + 1);

  /**
   * Whether the pointer is anywhere above or below the element, as well as on it.
   * The group around it pads it and clips anything outside, so a pointer pushed to
   * the edge of the screen would otherwise leave it. Only on the bar, which is what
   * sets `part`: a preview would light up from anywhere in its column.
   */
  const hoverColumn =
    (report: (over: boolean) => void): Attachment<HTMLElement> =>
    (element) => {
      const onMove = ({ clientX }: PointerEvent) => {
        const { left, right } = element.getBoundingClientRect();
        report(clientX >= left && clientX < right);
      };
      const onLeave = () => {
        report(false);
      };

      const root = document.documentElement;
      addEventListener("pointermove", onMove);
      root.addEventListener("pointerleave", onLeave);
      return () => {
        removeEventListener("pointermove", onMove);
        root.removeEventListener("pointerleave", onLeave);
        report(false);
      };
    };

  const reportWidth =
    (report: (width: number) => void): Attachment<HTMLElement> =>
    (element) => {
      const observer = new ResizeObserver(() => {
        rem = remToPx(1);
        report(element.getBoundingClientRect().width);
      });
      observer.observe(element);
      return () => {
        observer.disconnect();
      };
    };
</script>

{#snippet playIcon()}
  {#if session.isPlaying}<Pause />{:else}<Play />{/if}
{/snippet}

{#snippet dial()}
  <Meter
    animate={false}
    class="media-dial h-(--bead-size) stroke-zb-accent"
    percent={progress}
  >
    {@render playIcon()}
  </Meter>
{/snippet}

{#snippet skip(label: string, onclick: (() => void) | undefined, next: boolean)}
  {@const Icon = next ? SkipForward : SkipBack}
  <button
    class="skip relative flex h-full w-7 items-center justify-center transition hover:text-zb-accent"
    aria-label={label}
    {onclick}
  >
    <Icon />
  </button>
{/snippet}

{#snippet play(size = "h-full w-7")}
  <button
    class={[
      "relative flex items-center justify-center transition hover:text-zb-accent",
      size
    ]}
    aria-label="Toggle"
    onclick={ontoggle}
  >
    {@render playIcon()}
  </button>
{/snippet}

{#snippet bars()}
  {#if equalizer}
    <button
      class={["bars", session.isPlaying && "playing", peek && "peek"]}
      aria-label="Toggle"
      onclick={ontoggle}
    >
      {#each { length: BARS }, bar}
        <i style:--bar={bar}></i>
      {/each}
      <span class="bars-icon">{@render playIcon()}</span>
    </button>
  {/if}
{/snippet}

{#snippet title()}
  {@render bars()}
  <button
    {@attach part && hoverColumn((over) => (titleHovered = over))}
    {@attach opens}
    class={[
      "relative flex h-full min-w-0 items-center overflow-hidden transition",
      titleHovered && "text-zb-accent"
    ]}
    aria-label={opens ? "Media details" : "Toggle"}
    onclick={opens ? undefined : ontoggle}
  >
    {#if AppIcon}<AppIcon class="ml-2 flex-none" />{/if}
    <Collapsible {part} when={true} full={() => widest} floor={() => narrowest}>
      <div
        class={[
          "relative flex items-center justify-center px-2",
          layout.ready && "transition-[width] ease-(--ease)"
        ]}
        style:width="{shownWidth}px"
      >
        <span
          {@attach reportWidth((next) => (textWidth = next))}
          class="invisible absolute grid whitespace-nowrap"
          aria-hidden="true"
        >
          <span
            {@attach reportWidth((next) => (titleWidth = next))}
            class="w-max [grid-area:1/1]"
          >
            {session.title}
          </span>
          <span
            {@attach reportWidth((next) => (timeWidth = next))}
            class="w-max tabular-nums [grid-area:1/1]"
          >
            {secondsToHms(session.endTime)}/{secondsToHms(session.endTime)}
          </span>
        </span>
        <span
          class={[
            "transition",
            fits ? "fade-end" : "max-w-full min-w-0",
            timeShown && "translate-y-full opacity-0"
          ]}
        >
          {#if fits}
            <p class="whitespace-nowrap">{session.title}</p>
          {:else}
            <!-- Too long for the room it has, so it scrolls through. -->
            <Marquee>{session.title}</Marquee>
          {/if}
        </span>
        <span
          class={[
            "absolute inset-y-0 right-2 left-2 inline-flex items-center justify-center whitespace-nowrap tabular-nums",
            "transition-all",
            !timeShown && "-translate-y-full",
            !timeShown && session.title && "opacity-0"
          ]}
        >
          {secondsToHms(timePosition)}/{secondsToHms(session.endTime)}
        </span>
      </div>
    </Collapsible>
  </button>
{/snippet}

<div
  class="relative mr-3 flex h-full items-center"
  role="group"
  aria-label="Media"
  {@attach part && hoverColumn((over) => (hovered = over))}
>
  {#if style === "pill"}
    <BeadPill>
      <Reveal when={skips}>
        <BeadButton label="Previous" tone="--accent" onclick={onprevious}>
          <SkipBack />
        </BeadButton>
      </Reveal>
      <BeadButton label="Toggle" tone="--accent" onclick={ontoggle}>
        {@render dial()}
      </BeadButton>
      <Reveal when={skips} anchor="end">
        <BeadButton label="Next" tone="--accent" onclick={onnext}>
          <SkipForward />
        </BeadButton>
      </Reveal>
    </BeadPill>
    {@render title()}
  {:else if style === "tucked"}
    <Collapsible when={untucked} fly={false} anchor="end">
      {@render skip("Previous", onprevious, false)}
    </Collapsible>
    <button
      class="flex h-full items-center px-1 transition hover:text-zb-accent"
      aria-label="Toggle"
      onclick={ontoggle}
    >
      {@render dial()}
    </button>
    <Collapsible when={untucked} fly={false}>
      {@render skip("Next", onnext, true)}
    </Collapsible>
    {@render title()}
  {:else if style === "capsule"}
    <div
      class="capsule relative flex h-(--pill-height) items-center overflow-hidden rounded-full bg-zb-surface-2 pr-3 pl-0.5"
    >
      <span class="fill" style:translate="{progress - 100}%"></span>
      <Reveal when={skips}>{@render skip("Previous", onprevious, false)}</Reveal
      >
      {@render play("size-(--bead-size)")}
      <Reveal when={skips}>{@render skip("Next", onnext, true)}</Reveal>
      {@render title()}
    </div>
  {:else}
    <Collapsible when={untucked} fly={false} anchor="end">
      <div class="flex h-full">
        {#if skips}{@render skip("Previous", onprevious, false)}{/if}
        {@render play()}
        {#if skips}{@render skip("Next", onnext, true)}{/if}
      </div>
    </Collapsible>
    {@render title()}
  {/if}
</div>

<style>
  /*
   * Sized like the icons of the beads, so they stay in the middle of the dial and the
   * capsule at any display scale. The dial's icon sits inside the meter, not directly
   * in its button.
   */
  :global(.media-dial) :global(:is(.lucide-icon, .tabler-icon)),
  .capsule :global(button > :is(.lucide-icon, .tabler-icon)) {
    width: var(--bead-icon);
    height: var(--bead-icon);
  }

  /* Reaches into the space beside the title, and fades out over it, so a title with
    room to spare is never faded itself. */
  .fade-end {
    overflow: hidden;
    margin-right: -0.5rem;
    padding-right: 0.5rem;
    mask-image: linear-gradient(
      to right,
      #000 calc(100% - 0.5rem),
      transparent
    );
    white-space: nowrap;
  }

  /* As wide as the capsule and slid into view, as moving it lays nothing out. */
  .fill {
    position: absolute;
    inset: 0;
    border-radius: 999px;
    background: color-mix(in srgb, hsl(var(--accent)) 30%, hsl(var(--bg)));
    transition: translate var(--time-melt) var(--spring-melt);
  }

  /* Its size is fixed, so the bars changing height lay out nothing around it. */
  .bars {
    position: relative;
    display: flex;
    contain: size layout;
    width: 2.5rem;
    height: 2rem;
    flex: none;
    align-items: center;
    justify-content: center;
    gap: 0.19rem;
  }

  .bars i {
    width: 0.25rem;
    height: 0.3rem;
    border-radius: 999px;
    background: color-mix(
      in srgb,
      hsl(var(--volume-start)) calc(var(--bar) * 25%),
      hsl(var(--volume-end))
    );
    transition:
      height var(--time-soft) var(--spring-soft),
      opacity var(--transition-duration) var(--spring-out);
  }

  .bars.playing i {
    animation: dance calc(620ms + var(--bar) * 110ms) ease-in-out infinite
      alternate;
    animation-delay: calc(var(--bar) * -170ms);
  }

  @keyframes dance {
    from {
      height: 0.3rem;
    }

    to {
      height: 1.25rem;
    }
  }

  .bars-icon {
    position: absolute;
    display: grid;
    opacity: 0;
    transition: opacity var(--transition-duration) var(--spring-out);
  }

  .bars:hover i,
  .bars.peek i {
    opacity: 0.18;
  }

  .bars:hover .bars-icon,
  .bars.peek .bars-icon {
    opacity: 1;
  }

  /* Resting, they stand at one height in the middle of their range. */
  :global(.still) .bars.playing i {
    height: 0.8rem;
    animation: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .bars.playing i {
      height: 0.8rem;
      animation: none;
    }
  }
</style>
