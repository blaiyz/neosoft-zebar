<script lang="ts">
  import type { Field } from "#lib/config_form.ts";
  import { isDocument } from "#lib/config_document.ts";
  import { config, updateSetting } from "#lib/state/config.svelte.ts";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import Slider from "../Slider.svelte";
  import Toggle from "../Toggle.svelte";
  import Choice from "./Choice.svelte";
  import Description from "./Description.svelte";
  import Stepper from "./Stepper.svelte";

  type Props = {
    field: Field;
    /** For a field that isn't the setting at `field.path`: its value now. */
    current?: unknown;
    /** Saves such a field, and returns what's wrong with the value if it can't. */
    save?: (value: unknown) => string[];
    /** Goes back to the value it had before it was changed. */
    reset?: (() => void) | undefined;
  };

  let { field, current, save, reset }: Props = $props();

  let problem = $state<string | null>(null);

  const read = (path: string) => {
    let value: unknown = config;
    for (const key of path.split(".")) {
      value = isDocument(value) ? value[key] : undefined;
    }
    return value;
  };

  let value = $derived(save ? current : read(field.path));

  const change = (next: unknown) => {
    const [issue] = save?.(next) ?? updateSetting(field.path, next);
    problem = issue?.slice(issue.indexOf(": ") + 2) ?? null;
  };

  /** Where a slider is while it's held, as it only saves once it's let go. */
  let sliding = $state<number | null>(null);
</script>

<div
  class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-control px-2.5 py-2"
>
  <div class="min-w-60 flex-1">
    <div class="flex items-center gap-2">
      {field.label}
      {#if reset}
        <button
          class="text-sm text-zb-dim hover:text-zb-accent"
          aria-label="Reset {field.label}"
          onclick={reset}
        >
          <RotateCcw />
        </button>
      {/if}
    </div>
    {#if field.description}<Description text={field.description} />{/if}
    {#if problem}
      <p class="mt-0.5 text-sm text-zb-icon">{problem}</p>
    {/if}
  </div>

  {#if field.control.type === "toggle"}
    <Toggle label={field.label} checked={value === true} onchange={change} />
  {:else if field.control.type === "choice"}
    <Choice
      label={field.label}
      options={field.control.options}
      {value}
      onchange={change}
    />
  {:else if field.control.type === "slider"}
    <div class="slider flex flex-none items-center gap-3">
      <div class="flex-1">
        <Slider
          value={value as number}
          label={field.label}
          min={field.control.minimum}
          max={field.control.maximum}
          wheel={false}
          onchange={(next: number) => {
            sliding = next;
          }}
          onrelease={(next: number) => {
            sliding = null;
            if (next !== value) change(next);
          }}
        />
      </div>
      <span class="w-10 text-right font-mono text-[0.9rem]"
        >{sliding ?? value}%</span
      >
    </div>
  {:else if field.control.type === "number" && field.control.step}
    <Stepper
      value={value as number}
      label={field.label}
      step={field.control.step}
      min={field.control.minimum}
      max={field.control.maximum}
      onchange={change}
    />
  {:else if field.control.type === "number"}
    {@const { nullable } = field.control}
    <input
      class="field-input"
      type="number"
      aria-label={field.label}
      min={field.control.minimum}
      max={field.control.maximum}
      value={(value as number | null) ?? ""}
      onchange={({ currentTarget: input }) => {
        change(nullable && input.value === "" ? null : input.valueAsNumber);
      }}
    />
  {:else}
    {@const { nullable } = field.control}
    <input
      class="field-input"
      type="text"
      aria-label={field.label}
      spellcheck="false"
      value={(value as string | null) ?? ""}
      onchange={({ currentTarget: { value: text } }) => {
        change(nullable && text === "" ? null : text);
      }}
    />
  {/if}
</div>

<style>
  .slider {
    --slider-start: var(--tone);
    --slider-end: var(--tone);

    width: 17rem;
  }
</style>
