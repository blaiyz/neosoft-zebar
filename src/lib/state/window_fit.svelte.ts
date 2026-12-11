import { invoke } from "@tauri-apps/api/core";
import { config, configStatus } from "#lib/state/config.svelte.ts";
import { remToPx } from "#lib/state/layout.svelte.ts";

/**
 * Room added either side while the bar grows, in rem, so that a section opening up
 * over several frames isn't cut off while the region catches up with it.
 */
const HEADROOM = 4;
/**
 * How long the bar has to stay as it is before the region closes in to fit it
 * exactly, in milliseconds.
 */
const SHRINK_DELAY = 1000;

/** Across the window, in CSS pixels from its left edge. */
type Span = { left: number; right: number };

const isActive = () =>
  configStatus.loaded &&
  config.bar.fitWindowToGroups &&
  !config.taskbarIntegration.enabled;

/** The spans with those that touch or overlap joined into one. */
function merged(spans: Span[]) {
  const result: Span[] = [];
  for (const span of spans.toSorted((a, b) => a.left - b.left)) {
    const last = result.at(-1);
    if (last && span.left <= last.right) {
      last.right = Math.max(last.right, span.right);
    } else {
      result.push({ ...span });
    }
  }
  return result;
}

/**
 * What has to show: each group with what it draws outside itself, like the curves
 * that join it to the edge, and the background when there is one. A fillet that a
 * flyout grows out of is counted at its full size, as it's scaled up from nothing
 * when the flyout opens, which nothing here would notice.
 */
function neededSpans(root: HTMLElement) {
  const spans: Span[] = [];
  const add = (left: number, right: number) => {
    if (right > left) spans.push({ left, right });
  };

  for (const background of root.querySelectorAll("[data-bar-background]")) {
    const rect = background.getBoundingClientRect();
    add(rect.left, rect.right);
  }
  for (const group of root.querySelectorAll<HTMLElement>("[data-bar-group]")) {
    const rect = group.getBoundingClientRect();
    if (rect.width === 0) continue;
    add(rect.left, rect.right);
    for (const part of group.children) {
      if (!(part instanceof HTMLElement)) continue;
      // Its place without the scale it animates with.
      const from = rect.left + part.offsetLeft;
      add(from, from + part.offsetWidth);
    }
  }
  return merged(spans);
}

/** Whether each of `inner` lies within one of `outer`. */
const covers = (outer: Span[], inner: Span[]) =>
  inner.every((span) =>
    outer.some(
      (around) =>
        around.left <= span.left + 0.5 && span.right <= around.right + 0.5
    )
  );

/**
 * Limits the window to the spans, at its full height, so that clicks anywhere else
 * reach what's behind it. In physical pixels, rounded outwards so that no edge of
 * what shows is cut off.
 */
function regionOf(spans: Span[]) {
  const scale = devicePixelRatio;
  const height = Math.ceil(innerHeight * scale);
  return spans.map(({ left, right }) => {
    const x = Math.floor(left * scale);
    return { x, y: 0, width: Math.ceil(right * scale) - x, height };
  });
}

function setRegion(rects: ReturnType<typeof regionOf> | null) {
  invoke("set_window_region", { rects }).catch((error: unknown) => {
    console.error("Error fitting the window to the bar:", error);
  });
}

/**
 * Call while the bar initializes, with the element that holds it. With
 * `bar.fitWindowToGroups` on, the window only takes clicks where something shows on
 * the bar, so that the rest of the edge of the screen works as if the bar weren't
 * there. The window itself stays where Zebar put it.
 *
 * It grows at once, with some room to spare so that nothing is cut off as a section
 * opens up, and fits the bar exactly once it has stayed the same for a moment.
 */
export function initWindowFit(root: () => HTMLElement | undefined) {
  $effect(() => {
    const element = root();
    if (!element || !isActive()) return;

    /** The spans the window is limited to. */
    let shown: Span[] | null = null;
    let sent = "";
    let shrinkTimer: ReturnType<typeof setTimeout> | undefined;
    let frame = 0;

    const apply = (spans: Span[]) => {
      shown = spans;
      const rects = regionOf(spans);
      const key = JSON.stringify(rects);
      if (key === sent) return;
      sent = key;
      setRegion(rects);
    };

    const measure = () => {
      const needed = neededSpans(element);
      if (!shown || !covers(shown, needed)) {
        const room = shown ? remToPx(HEADROOM) : 0;
        apply(
          merged(
            needed.map(({ left, right }) => ({
              left: left - room,
              right: right + room
            }))
          )
        );
      }
      clearTimeout(shrinkTimer);
      shrinkTimer = setTimeout(() => {
        apply(neededSpans(element));
      }, SHRINK_DELAY);
    };

    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };

    // Groups come and go, so the observed set follows the page. A group can also
    // move without changing size, like when the space around it does, which only
    // shows in the size of what holds it, padding included.
    const resizes = new ResizeObserver(schedule);
    const observeAll = () => {
      resizes.disconnect();
      resizes.observe(element);
      for (const target of element.querySelectorAll(
        "[data-bar-group], [data-bar-background]"
      )) {
        resizes.observe(target);
        if (target.parentElement) {
          resizes.observe(target.parentElement, { box: "border-box" });
        }
      }
      schedule();
    };
    const mutations = new MutationObserver(observeAll);
    mutations.observe(element, { childList: true, subtree: true });
    observeAll();

    return () => {
      clearTimeout(shrinkTimer);
      cancelAnimationFrame(frame);
      resizes.disconnect();
      mutations.disconnect();
      setRegion(null);
    };
  });
}
