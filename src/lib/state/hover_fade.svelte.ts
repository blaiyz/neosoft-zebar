import { cursorPosition } from "@tauri-apps/api/window";
import type { Attachment } from "svelte/attachments";
import { currentWidget } from "zebar";
import { toggleModes } from "#lib/state/binding_modes.svelte.ts";
import { config, configStatus } from "#lib/state/config.svelte.ts";
import { flyoutOpener } from "#lib/state/flyouts.svelte.ts";

/** How often the pointer is looked for while the bar can't see it, in milliseconds. */
const POLL_INTERVAL = 100;

export type FadeSection = "left" | "middle" | "right";
const fadeSections: FadeSection[] = ["left", "middle", "right"];

const columns: Partial<Record<FadeSection, HTMLElement | undefined>> = {};

let hovered = $state<FadeSection | null>(null);

/** Whether sections fade under the pointer right now, following `bar.hoverFade`. */
const isActive = () =>
  configStatus.loaded &&
  (config.bar.hoverFade === "always" ||
    (config.bar.hoverFade === "clickthrough" && toggleModes.clickThrough));

/**
 * Whether a section is faded. One that a flyout is growing out of stays as it is, as
 * it was opened to be looked at.
 */
export function isFaded(section: FadeSection) {
  if (!isActive() || hovered !== section) return false;
  const opener = flyoutOpener();
  return !(opener && columns[section]?.contains(opener));
}

/** Marks the element that holds a section's groups, which is what fades. */
export const fadeColumn =
  (section: FadeSection): Attachment<HTMLElement> =>
  (element) => {
    columns[section] = element;
    return () => {
      if (columns[section] === element) columns[section] = undefined;
    };
  };

/**
 * The span of a section's groups. The middle's groups can sit outside the element
 * that holds them, either side of the taskbar's icons.
 */
function rangeOf(section: FadeSection) {
  const groups = columns[section]?.querySelectorAll("[data-bar-group]") ?? [];
  let left = Infinity;
  let right = -Infinity;
  for (const group of groups) {
    const rect = group.getBoundingClientRect();
    left = Math.min(left, rect.left);
    right = Math.max(right, rect.right);
  }
  return left < right ? { left, right } : null;
}

function point(x: number, y: number) {
  for (const section of fadeSections) {
    const area = rangeOf(section);
    if (!area) continue;
    // The full height of the window counts, since the pointer often sits at the
    // edge of the screen, past the group.
    if (x >= area.left && x < area.right && y >= 0 && y < innerHeight) {
      hovered = section;
      return;
    }
  }
  hovered = null;
}

/**
 * Call while the bar initializes. While click-through is on, the bar gets no pointer
 * events, so the pointer's place on screen is asked for instead, and only then.
 */
export function initHoverFade() {
  $effect(() => {
    if (!isActive()) {
      hovered = null;
      return;
    }

    if (!toggleModes.clickThrough) {
      const onMove = ({ clientX, clientY }: PointerEvent) => {
        point(clientX, clientY);
      };
      const onLeave = () => {
        hovered = null;
      };
      const root = document.documentElement;
      addEventListener("pointermove", onMove);
      root.addEventListener("pointerleave", onLeave);
      return () => {
        removeEventListener("pointermove", onMove);
        root.removeEventListener("pointerleave", onLeave);
        hovered = null;
      };
    }

    const window = currentWidget().tauriWindow;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const [cursor, origin] = await Promise.all([
          cursorPosition(),
          window.outerPosition()
        ]);
        if (stopped) return;
        const scale = devicePixelRatio;
        point((cursor.x - origin.x) / scale, (cursor.y - origin.y) / scale);
      } catch {
        if (!stopped) hovered = null;
      }
      if (!stopped) timer = setTimeout(() => void poll(), POLL_INTERVAL);
    };
    void poll();

    return () => {
      stopped = true;
      clearTimeout(timer);
      hovered = null;
    };
  });
}
