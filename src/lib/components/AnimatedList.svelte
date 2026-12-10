<script lang="ts" generics="T">
  import { motion } from "#lib/state/motion.svelte.ts";
  import type { Snippet } from "svelte";
  import { onDestroy, untrack } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { ClassValue } from "svelte/elements";

  /**
   * A row or a grid that animates items entering, leaving and moving, and its own
   * size.
   *
   * Items are positioned from measured widths instead of by the normal flow, and
   * CSS transitions move them. A transition continues from wherever the element
   * currently is, so a change that arrives halfway through another one can't make
   * anything jump. Leaving items stay rendered with their last value, and an item
   * that returns before it has gone turns around.
   *
   * Items grow and shrink as fast as their space opens and closes, so that they
   * always fit in it. One that replaces another takes over its space.
   */
  type Props = {
    items: T[];
    key: (item: T) => string | number;
    item: Snippet<[T]>;
    /** The side that stays still while the row changes width. */
    anchor?: "start" | "end";
    /** Lays items out in a grid of this many columns, sized by the largest item. */
    columns?: number;
    class?: ClassValue;
  };

  let {
    items,
    key,
    item,
    anchor = "start",
    columns,
    class: className
  }: Props = $props();

  class Entry {
    id: string | number;
    value: T;
    /** Where it starts, or where its middle is while it's `centred`. */
    offset = $state(0);
    row = $state(0);
    /** Whether it has no space of its own, on its way in or out. */
    centred = $state(false);
    leaving = $state(false);
    /** Whether it moves with a transition. */
    placed = $state(false);
    measured = false;
    /** The part that grows and shrinks. */
    face: Element | null = null;
    width = 0;
    height = 0;
    /** Once it's leaving, the item that took over its space. */
    successor: Entry | null = null;
    /** Once it's leaving, the item that was before it. */
    previous: Entry | null = null;
    removal: ReturnType<typeof setTimeout> | undefined;

    constructor(id: string | number, value: T) {
      this.id = id;
      this.value = $state.raw(value);
    }
  }

  // Entries are only ever appended, so that the order on screen can change without
  // moving a DOM node, which would cancel its running transitions.
  let entries = $state.raw<Entry[]>([]);
  /** Those that aren't leaving, in order from the side that stays still. */
  let shown: Entry[] = [];

  let list = $state<HTMLElement>();
  let width = $state(0);
  let height = $state<number>();
  let settled = $state(false);

  const findEntry = (id: string | number) =>
    entries.find((entry) => entry.id === id);

  const middleOf = (entry: Entry): number => {
    if (entry.leaving) {
      return entry.successor
        ? middleOf(entry.successor)
        : endOf(entry.previous);
    }
    return entry.centred ? entry.offset : entry.offset + entry.width / 2;
  };

  /** Where the space of an item ends, or where it was if it has closed. */
  const endOf = (entry: Entry | null): number => {
    if (!entry) return 0;
    if (entry.leaving) return endOf(entry.successor ?? entry.previous);
    return entry.centred ? entry.offset : entry.offset + entry.width;
  };

  const place = () => {
    if (columns) {
      placeInGrid(columns);
      return;
    }

    let offset = 0;
    for (const entry of shown) {
      if (!entry.measured) continue;
      entry.centred = false;
      entry.offset = offset;
      offset += entry.width;
    }
    width = offset;

    for (const entry of entries) {
      if (!entry.leaving) continue;
      entry.offset = middleOf(entry);
      entry.centred = true;
    }
  };

  const placeInGrid = (perRow: number) => {
    const cellWidth = Math.max(0, ...shown.map((entry) => entry.width));
    const cellHeight = Math.max(0, ...shown.map((entry) => entry.height));

    for (const [index, entry] of shown.entries()) {
      entry.offset = (index % perRow) * cellWidth;
      entry.row = Math.floor(index / perRow) * cellHeight;
    }

    width = Math.min(shown.length, perRow) * cellWidth;
    height = Math.ceil(shown.length / perRow) * cellHeight;
  };

  const leave = (entry: Entry) => {
    entry.leaving = true;
    entry.removal = setTimeout(() => {
      entries = entries.filter((other) => other !== entry);
    }, motion.duration);
  };

  /** Where an item is right now, partway through a change or not. */
  const currentSpan = ({ face, offset }: Entry) => {
    if (!list || !face) return { middle: offset, end: offset };
    const row = list.getBoundingClientRect();
    const { left, right } = face.getBoundingClientRect();
    const [near, far] =
      anchor === "end"
        ? [row.right - right, row.right - left]
        : [left - row.left, right - row.left];
    return { middle: (near + far) / 2, end: far };
  };

  /** The arriving items between one that stays, or the start, and the next one. */
  const arrivalsAfter = (stayed: Entry | null, arriving: Entry[]) => {
    const rest = stayed ? shown.slice(shown.indexOf(stayed) + 1) : shown;
    const end = rest.findIndex((entry) => !arriving.includes(entry));
    return end < 0 ? rest : rest.slice(0, end);
  };

  /**
   * Pairs each leaving item with one arriving in the same place, between the same
   * two items that stay, and starts the rest where their space is about to open.
   */
  const handOver = (before: Entry[], arriving: Entry[]) => {
    let previous: Entry | null = null;
    let successors = arrivalsAfter(null, arriving);
    for (const entry of before) {
      if (entry.leaving) {
        entry.previous = previous;
        entry.successor = successors[0] ?? null;
        successors = successors.slice(1);
      } else {
        successors = arrivalsAfter(entry, arriving);
      }
      previous = entry;
    }

    if (arriving.length === 0) return;
    let end = 0;
    for (const entry of shown) {
      const old = before.find(
        (other) => other.leaving && other.successor === entry
      );
      const span = old || entry.measured ? currentSpan(old ?? entry) : null;
      if (!entry.measured) {
        entry.centred = true;
        entry.offset = span?.middle ?? end;
      }
      if (span) end = span.end;
    }
  };

  const reconcile = (next: T[]) => {
    const before = shown;
    const nextIds = next.map(key);
    for (const entry of before) {
      if (!nextIds.includes(entry.id)) leave(entry);
    }

    const arriving: Entry[] = [];
    shown = next.map((value) => {
      const id = key(value);
      const known = findEntry(id);
      if (!known) {
        const entry = new Entry(id, value);
        entries = [...entries, entry];
        arriving.push(entry);
        return entry;
      }

      if (known.leaving) {
        clearTimeout(known.removal);
        known.leaving = false;
        known.successor = null;
        known.previous = null;
        arriving.push(known);
      }
      known.value = value;
      return known;
    });
    if (anchor === "end") shown.reverse();

    if (!columns) handOver(before, arriving);
    place();
  };

  // Also runs here, not only in the effect, so that the prerendered HTML has the items.
  reconcile(untrack(() => items));

  $effect.pre(() => {
    const next = items;
    untrack(() => {
      reconcile(next);
    });
  });

  /**
   * Things start animating after the first paint, so that they appear in place at
   * first.
   */
  const afterFirstPaint = (callback: () => void) => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(callback);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  };

  const measure =
    (entry: Entry): Attachment<HTMLElement> =>
    (element) => {
      const update = (newWidth: number, newHeight: number) => {
        entry.measured = true;
        entry.face = element.firstElementChild;
        entry.width = newWidth;
        entry.height = newHeight;
        place();
      };

      // Reading the size also settles the style the item starts from, which its
      // transitions need.
      const { width: startWidth, height: startHeight } =
        element.getBoundingClientRect();
      // Untracked, so that the attachment only runs again for a new element.
      untrack(() => {
        update(startWidth, startHeight);
        // In a grid, an item starts out where it belongs instead of moving there.
        if (settled && !columns) entry.placed = true;
      });

      const observer = new ResizeObserver(([resized]) => {
        const size = resized?.borderBoxSize[0];
        if (size) update(size.inlineSize, size.blockSize);
      });
      observer.observe(element);

      const cancelFrames = afterFirstPaint(() => {
        entry.placed = true;
      });

      return () => {
        cancelFrames();
        observer.disconnect();
      };
    };

  // Set here and not from a measured item, because a list can start out empty and
  // its first item has to animate the width as well.
  $effect(() =>
    afterFirstPaint(() => {
      settled = true;
    })
  );

  const translate = ({ offset, row, centred }: Entry) => {
    const x = anchor === "end" ? -offset : offset;
    const half = anchor === "end" ? "+ 50%" : "- 50%";
    return `${centred ? `calc(${x}px ${half})` : `${x}px`} ${row}px`;
  };

  onDestroy(() => {
    for (const entry of entries) clearTimeout(entry.removal);
  });
</script>

<div
  bind:this={list}
  class={["list", className]}
  class:settled
  class:grid={columns !== undefined}
  style:width="{width}px"
  style:height={height === undefined ? undefined : `${height}px`}
>
  {#each entries as entry (entry.id)}
    <div
      class={["slot", anchor]}
      class:placed={entry.placed}
      style:translate={translate(entry)}
      {@attach measure(entry)}
    >
      <div class="face" class:leaving={entry.leaving}>
        {@render item(entry.value)}
      </div>
    </div>
  {/each}
</div>

<style>
  .list {
    position: relative;
    height: 100%;
    flex: none;
  }

  .list.settled {
    transition:
      width var(--transition-duration) var(--ease),
      height var(--transition-duration) var(--ease);
  }

  .slot {
    position: absolute;
    inset-block: 0;
    width: max-content;
    pointer-events: none;
  }

  /* An item on its way out would otherwise stick out of a grid that's shrinking. */
  .list.grid {
    overflow: clip;
  }

  .list.grid > .slot {
    inset-block: 0 auto;
  }

  .slot.start {
    left: 0;
  }

  .slot.end {
    right: 0;
  }

  .slot.placed {
    transition: translate var(--transition-duration) var(--ease);
  }

  .face {
    display: flex;
    height: 100%;
    align-items: center;
    pointer-events: auto;
    transition:
      opacity var(--transition-duration) var(--ease),
      transform var(--transition-duration) var(--ease);

    @starting-style {
      opacity: 0;
      transform: scale(0);
    }
  }

  .face.leaving {
    opacity: 0;
    transform: scale(0);
    pointer-events: none;
  }
</style>
