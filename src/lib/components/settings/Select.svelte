<script lang="ts" generics="T extends string">
  import Check from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import type { Snippet } from "svelte";

  type Props = {
    value: T;
    options: { value: T; label: string }[];
    label: string;
    onchange: (value: T) => void;
    /** Drawn before the name of an option. */
    icon?: Snippet<[T]>;
  };

  let { value, options, label, onchange, icon }: Props = $props();

  const id = $props.id();
  let menu = $state<HTMLElement>();
  let isOpen = $state(false);
  let current = $derived(options.find((option) => option.value === value));

  const focusOn = (index: number) => {
    const items = menu?.querySelectorAll<HTMLElement>('[role="option"]');
    if (items?.length) items[(index + items.length) % items.length]?.focus();
  };

  const onToggle = ({ newState }: ToggleEvent) => {
    isOpen = newState === "open";
    if (!isOpen) return;
    focusOn(
      Math.max(
        0,
        options.findIndex((option) => option.value === value)
      )
    );
  };

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const target = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      Home: 0,
      End: -1
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    focusOn(target);
  };
</script>

<button
  class="select"
  class:open={isOpen}
  style:anchor-name="--{id}"
  popovertarget={id}
  aria-haspopup="listbox"
  aria-expanded={isOpen}
  aria-label="{label}: {current?.label ?? ''}"
>
  {#if icon && current}{@render icon(current.value)}{/if}
  <span class="name">{current?.label}</span>
  <span class="chevron"><ChevronDown /></span>
</button>
<!-- A popover is drawn above everything, so the page around it can't cut it off. -->
<div
  bind:this={menu}
  {id}
  class="menu"
  style:position-anchor="--{id}"
  popover="auto"
  role="listbox"
  aria-label={label}
  ontoggle={onToggle}
>
  {#each options as option, index (option.value)}
    <button
      class={["option", option.value === value && "on"]}
      role="option"
      aria-selected={option.value === value}
      tabindex="-1"
      onclick={() => {
        menu?.hidePopover();
        if (option.value !== value) onchange(option.value);
      }}
      onkeydown={(event) => {
        onKeyDown(event, index);
      }}
    >
      {#if icon}{@render icon(option.value)}{/if}
      <span class="name">{option.label}</span>
      {#if option.value === value}
        <span class="check"><Check /></span>
      {/if}
    </button>
  {/each}
</div>

<style>
  .select,
  .option {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    font-size: 0.93rem;
    text-align: left;
    transition: background-color var(--transition-duration) var(--spring-out);
  }

  .select {
    min-width: 0;
    height: 2.5rem;
    /* Next to another one, the one with the longer name gets more of the room. */
    flex: 1 1 auto;
    padding-inline: 0.8rem;
    border-radius: var(--control-radius);
    background: var(--surface-2);
  }

  .select:hover,
  .select.open {
    background: var(--surface-3);
  }

  .name {
    min-width: 0;
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chevron {
    color: var(--dim);
    transition: rotate var(--time-soft) var(--spring-soft);
  }

  .open .chevron {
    rotate: 180deg;
  }

  .menu {
    position: fixed;
    inset: auto;
    min-width: anchor-size(width);
    max-height: 20rem;
    margin: 0.35rem 0;
    padding: 0.3rem;
    overflow-y: auto;
    border: 0;
    border-radius: var(--control-radius);
    background: var(--surface-2);
    color: hsl(var(--text));
    box-shadow: 0 0.6rem 1.8rem rgb(0 0 0 / 0.35);
    opacity: 0;
    position-area: bottom span-right;
    position-try-fallbacks: flip-block;
    transform: translateY(-0.4rem) scale(0.97);
    transition:
      opacity var(--time-exit) var(--spring-out),
      transform var(--time-soft) var(--spring-soft),
      display var(--time-exit) allow-discrete,
      overlay var(--time-exit) allow-discrete;
  }

  .menu:popover-open {
    opacity: 1;
    transform: none;

    @starting-style {
      opacity: 0;
      transform: translateY(-0.4rem) scale(0.97);
    }
  }

  .option {
    width: 100%;
    height: 2.4rem;
    padding-inline: 0.6rem;
    border-radius: calc(var(--control-radius) - 0.3rem);
    color: var(--dim);
  }

  .option:hover,
  .option:focus-visible {
    background: var(--surface-3);
    color: hsl(var(--text));
    outline: none;
  }

  .option.on {
    color: hsl(var(--tone, var(--accent)));
    font-weight: 600;
  }
</style>
