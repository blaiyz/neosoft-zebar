/** How far to scroll for one step, which is one notch of a mouse wheel. */
const SCROLL_STEP = 100;

/**
 * Turns scrolling into single steps, forwards or backwards. Touchpads scroll by small
 * amounts, which add up to one.
 */
export function scrollSteps(onstep: (step: 1 | -1) => void) {
  let scrolled = 0;

  return ({ deltaY }: WheelEvent) => {
    scrolled += deltaY;
    if (Math.abs(scrolled) < SCROLL_STEP) return;
    const step = scrolled > 0 ? 1 : -1;
    scrolled = 0;
    onstep(step);
  };
}
