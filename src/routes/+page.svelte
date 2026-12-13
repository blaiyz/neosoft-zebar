<script lang="ts">
  import Group from "#lib/components/Group.svelte";
  import ProcessIcons from "#lib/components/ProcessIcons.svelte";
  import SectionRow from "#lib/components/SectionRow.svelte";
  import { initAutotiler } from "#lib/state/autotiler.svelte.ts";
  import { initBindingModes } from "#lib/state/binding_modes.svelte.ts";
  import { config, configStatus } from "#lib/state/config.svelte.ts";
  import {
    closeFlyout,
    initFlyoutWindow,
    openFlyout
  } from "#lib/state/flyouts.svelte.ts";
  import { initHistory } from "#lib/state/history.svelte.ts";
  import {
    fadeColumn,
    initHoverFade,
    isFaded,
    type FadeSection
  } from "#lib/state/hover_fade.svelte.ts";
  import {
    barArrangement,
    initLayout,
    isIslands,
    isItemShown,
    trackColumn
  } from "#lib/state/layout.svelte.ts";
  import {
    initMonitor,
    isOnPrimaryMonitor
  } from "#lib/state/monitor.svelte.ts";
  import { initMediaPresence } from "#lib/state/media.svelte.ts";
  import { trackActivity } from "#lib/state/motion.svelte.ts";
  import {
    barProviders,
    initProviders,
    providers
  } from "#lib/state/providers.svelte.ts";
  import { settingsWindow } from "#lib/state/settings_window.svelte.ts";
  import { applyBackgroundEffect } from "#lib/window_effects.ts";
  import { onMount } from "svelte";

  let glazewm = $derived(providers.glazewm);
  let arrangement = $derived(barArrangement());
  let taskbar = $derived(config.taskbarIntegration.enabled);

  // With taskbar integration, the middle group is in two around the taskbar's icons.
  let split = $derived(arrangement.middle.indexOf("taskbar"));
  let before = $derived(arrangement.middle.slice(0, split));
  let after = $derived(arrangement.middle.slice(split + 1));
  let middle = $derived(
    arrangement.middle.filter((item) => item !== "taskbar")
  );
  // A group whose items are all off, or waiting for their provider, isn't there.
  let leftShown = $derived(arrangement.left.some(isItemShown));
  let middleShown = $derived(middle.some(isItemShown));
  let rightShown = $derived(arrangement.right.some(isItemShown));
  let beforeShown = $derived(before.some(isItemShown));
  let afterShown = $derived(after.some(isItemShown));

  /**
   * The warning about ignored settings goes at the start of the first group, and in
   * the middle when no group shows, which then holds only the warning.
   */
  let warningIn = $derived(
    leftShown ? "left" : middleShown || !rightShown ? "middle" : "right"
  );
  let warningAlone = $derived(
    configStatus.issues.length > 0 && !leftShown && !middleShown && !rightShown
  );
  let gradientDirection = $derived(
    config.bar.gradient === "bottom"
      ? "bg-linear-to-t/srgb"
      : "bg-linear-to-b/srgb"
  );
  // With `backgroundSpan` set to `groups`, the background ends where the groups do,
  // margins included, so that none of it shows around them. Where their outer ends
  // are rounded, it stays 1px inside them with a curve that follows theirs, or its
  // antialiased edge shows through theirs.
  const roundedEnds = {
    top: "mx-px mb-px rounded-b-[calc(var(--radius)-1px)]",
    bottom: "mx-px mt-px rounded-t-[calc(var(--radius)-1px)]",
    floating: "m-px rounded-[calc(var(--radius)-1px)]"
  };
  let background = $derived([
    "absolute",
    config.bar.backgroundSpan === "widget"
      ? "inset-0"
      : [
          "top-zby right-zbr bottom-zby left-zbl",
          !config.bar.attachSides && roundedEnds[config.bar.direction]
        ]
  ]);
  let centered = $derived(config.bar.keepMiddleCentered);

  // A faded group lets what's behind the bar show through, so all of the background
  // fades with it, as the other groups have a fill of their own. It eases even on a
  // bar that's resting otherwise: with click-through on, the bar never hears of the
  // pointer that it would count as use.
  let fading = $derived(config.bar.hoverFade !== "off");
  let fadedOpacity = $derived(config.bar.hoverOpacity / 100);
  let fadeTime = $derived(
    config.performance.animations === "none" ? 0 : config.bar.transitionDuration
  );
  let anyFaded = $derived(
    isFaded("left") || isFaded("middle") || isFaded("right")
  );
  const opacityOf = (section: FadeSection) =>
    fading && isFaded(section) ? fadedOpacity : undefined;

  // As islands, the groups sit together in the middle, apart from each other by the
  // gap. Around the middle group, they take the middle three of five columns, so the
  // grid centres them as one, in the same layout as their widths change. A gap goes
  // after the left group and before the right one, only with a group beyond it.
  // Around the taskbar's icons, which have to stay in the centre, the columns stay
  // as they are, and what's either side of the icons joins the side columns. The
  // left and right groups keep the gap towards the middle as a margin, which holds
  // whether or not anything of the middle group is on their side.
  let islands = $derived(isIslands());
  let islandsGrid = $derived(islands && !taskbar);
  let gapAfterLeft = $derived(
    islandsGrid && leftShown && (middleShown || rightShown)
      ? config.bar.groupGap
      : undefined
  );
  let gapBeforeRight = $derived(
    islandsGrid && rightShown && middleShown ? config.bar.groupGap : undefined
  );
  let gapBesideTaskbar = $derived(
    islands && taskbar ? config.bar.groupGap : undefined
  );

  initAutotiler();
  initBindingModes();
  initProviders(barProviders);
  initLayout();
  initMediaPresence();
  initHistory();
  initHoverFade();
  initFlyoutWindow();
  trackActivity({
    // A flyout and the settings are part of the bar, and change how it looks.
    busy: () => openFlyout.value !== null || settingsWindow.value,
    // What changes in GlazeWM when someone switches windows or workspaces, opens or
    // closes a window, or changes its mode.
    changes: () => {
      return JSON.stringify([
        glazewm?.focusedContainer?.id,
        glazewm?.displayedWorkspace?.id,
        glazewm?.focusedWorkspace?.id,
        glazewm?.allWindows?.length,
        glazewm?.tilingDirection,
        glazewm?.isPaused,
        glazewm?.bindingModes?.map(({ name }) => name)
      ]);
    }
  });

  $effect(() => {
    if (configStatus.loaded) {
      void applyBackgroundEffect(config.bar.backgroundEffect);
    }
  });

  onMount(() => {
    initMonitor();
  });
</script>

<!-- A flyout closes when it loses focus. This is for when that doesn't reach it. -->
<svelte:window onpointerdown={closeFlyout} />

<div class="flex h-full w-full items-center">
  <div
    class="relative flex h-bar w-full items-stretch font-zb text-zb-size font-base text-zb-text"
  >
    <div
      class={["absolute inset-0", fading && "fade"]}
      style:opacity={fading && anyFaded ? fadedOpacity : undefined}
      style:--fade-time={fading ? `${fadeTime}ms` : undefined}
    >
      {#if config.bar.gradient !== "solid" && config.bar.gradient !== "disabled"}
        <div
          class={[
            background,
            gradientDirection,
            "from-zb-bg-focused to-transparent",
            !glazewm?.currentMonitor.hasFocus && "opacity-0"
          ]}
        ></div>
        <div
          class={[
            background,
            gradientDirection,
            "from-zb-bg-unfocused to-transparent",
            glazewm?.currentMonitor.hasFocus && "opacity-0"
          ]}
        ></div>
      {:else if config.bar.gradient === "solid"}
        <div
          class={[
            background,
            glazewm?.currentMonitor.hasFocus
              ? "bg-zb-bg-focused"
              : "bg-zb-bg-unfocused"
          ]}
        ></div>
      {/if}
    </div>
    <!-- Padding the outer columns, the margins keep the middle group in the centre.
      Around the grid, they centre it between them. -->
    <div
      class={[
        "relative z-10 my-zby grid w-full grid-rows-1 items-center",
        islandsGrid
          ? "grid-cols-[minmax(0,1fr)_auto_auto_auto_minmax(0,1fr)]"
          : "grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]",
        !centered && "mr-zbr ml-zbl"
      ]}
      {@attach trackColumn("row")}
    >
      <div
        class={[
          "fade flex h-full min-w-0",
          islandsGrid
            ? "col-start-2"
            : [islands ? "justify-end" : "justify-start", centered && "pl-zbl"]
        ]}
        style:opacity={opacityOf("left")}
        style:--fade-time="{fadeTime}ms"
        style:padding-right={gapAfterLeft}
        style:--island-gap={gapBesideTaskbar}
        {@attach trackColumn("left")}
        {@attach fadeColumn("left")}
      >
        {#if leftShown}
          <Group
            leftCurve={islands || !config.bar.attachSides}
            class={[
              "h-full max-w-full",
              gapBesideTaskbar && "mr-(--island-gap)"
            ]}
            innerClass={[
              "flex h-full items-center",
              islands
                ? "px-3"
                : [
                    "pr-4",
                    isOnPrimaryMonitor() ? "pl-zlby" : "pl-zlby-secondary"
                  ]
            ]}
          >
            <SectionRow
              items={arrangement.left}
              content="left"
              warning={warningIn === "left"}
            />
          </Group>
        {/if}
        {#if islands && taskbar}{@render beforeTaskbar()}{/if}
      </div>
      <div
        class={[
          "fade relative flex h-full items-center",
          islandsGrid && "col-start-3"
        ]}
        style:opacity={opacityOf("middle")}
        style:--fade-time="{fadeTime}ms"
        {@attach trackColumn("center")}
        {@attach fadeColumn("middle")}
      >
        {#if taskbar}
          <!-- The taskbar's icons stay in the centre, and the rest float either side,
            overlapping by a pixel so that no gap shows between them. -->
          {#if !islands}{@render beforeTaskbar()}{/if}
          <Group
            leftCurve={!beforeShown && !warningAlone}
            rightCurve={!afterShown}
            class="px-2"
          >
            <ProcessIcons />
          </Group>
          {#if !islands}{@render afterTaskbar()}{/if}
        {:else if middleShown || warningAlone}
          <Group class="h-full" innerClass="h-full px-3">
            <SectionRow
              items={middle}
              content="center"
              warning={warningIn === "middle"}
            />
          </Group>
        {/if}
      </div>
      <div
        class={[
          "fade flex h-full min-w-0",
          islandsGrid
            ? "col-start-4"
            : [islands ? "justify-start" : "justify-end", centered && "pr-zbr"]
        ]}
        style:opacity={opacityOf("right")}
        style:--fade-time="{fadeTime}ms"
        style:padding-left={gapBeforeRight}
        style:--island-gap={gapBesideTaskbar}
        {@attach trackColumn("right")}
        {@attach fadeColumn("right")}
      >
        {#if islands && taskbar}{@render afterTaskbar()}{/if}
        {#if rightShown}
          <Group
            rightCurve={islands || !config.bar.attachSides}
            class={[
              "h-full max-w-full",
              gapBesideTaskbar && "ml-(--island-gap)"
            ]}
            innerClass={[
              "flex h-full items-center justify-end",
              islands
                ? "px-3"
                : [
                    "pl-2",
                    isOnPrimaryMonitor() ? "pr-zrby" : "pr-zrby-secondary"
                  ]
            ]}
          >
            <SectionRow
              items={arrangement.right}
              content="right"
              warning={warningIn === "right"}
            />
          </Group>
        {/if}
      </div>
    </div>
  </div>
</div>

<!-- With taskbar integration, what's either side of its icons, overlapping them by a
  pixel so that no gap shows between them. Spread, it floats over the inner end of a
  column. As islands, it's at the end of the column, the gap away from the rest. -->
{#snippet beforeTaskbar()}
  {#if beforeShown || warningAlone}
    <Group
      rightCurve={false}
      class={["h-full translate-x-px", !islands && "right-full [&&]:absolute"]}
      innerClass="h-full pl-3"
    >
      <SectionRow
        items={before}
        content="before"
        warning={warningIn === "middle"}
      />
    </Group>
  {/if}
{/snippet}

{#snippet afterTaskbar()}
  {#if afterShown}
    <Group
      leftCurve={false}
      class={["h-full -translate-x-px", !islands && "left-full [&&]:absolute"]}
      innerClass="h-full pr-3"
    >
      <SectionRow
        items={after}
        content="after"
        warning={warningIn === "middle" && !beforeShown}
      />
    </Group>
  {/if}
{/snippet}

<style>
  .fade {
    transition: opacity var(--fade-time) ease-out;
  }
</style>
