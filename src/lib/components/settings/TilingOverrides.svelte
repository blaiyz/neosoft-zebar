<script lang="ts">
  import type { ConfigDocument } from "#lib/config_document.ts";
  import type { Field } from "#lib/config_form.ts";
  import { tilingLayouts } from "#lib/config_schema.ts";
  import { config, updateConfig } from "#lib/state/config.svelte.ts";
  import {
    layoutNames,
    withException,
    type Exception,
    type Layout,
    type Size
  } from "#lib/tiling/layouts.ts";
  import Plus from "@lucide/svelte/icons/plus";
  import SlidersHorizontal from "@lucide/svelte/icons/sliders-horizontal";
  import X from "@lucide/svelte/icons/x";
  import Button from "../Button.svelte";
  import TilingPreview from "../TilingPreview.svelte";
  import Select from "./Select.svelte";
  import SettingField from "./SettingField.svelte";
  import { layoutFields } from "./tiling_fields.ts";

  type Group = "workspaces" | "monitors";
  /** A workspace by name, or a monitor by number or by shape. */
  type Place = { group: Group; key: string };
  type Kind = "workspace" | "monitor" | "vertical" | "ultrawide";
  type Choice = Layout | "off" | "default";
  type Part = "master" | "splitting" | "windows";

  const kinds: { value: Kind; label: string }[] = [
    { value: "workspace", label: "Workspace" },
    { value: "monitor", label: "Monitor" },
    { value: "vertical", label: "Vertical monitors" },
    { value: "ultrawide", label: "Ultrawide monitors" }
  ];
  const choices: { value: Choice; label: string }[] = [
    { value: "default", label: "Same as default" },
    ...tilingLayouts.map((value) => ({ value, label: layoutNames[value] })),
    { value: "off", label: "No auto tiling" }
  ];
  const parts: Part[] = ["master", "splitting", "windows"];

  const WIDE = { width: 1920, height: 1080 };
  const shapes: Partial<Record<Kind, Size>> = {
    vertical: { width: 1080, height: 1920 },
    ultrawide: { width: 2560, height: 1080 }
  };

  let problem = $state("");
  /** The place whose own settings are showing. */
  let opened = $state("");

  const idOf = ({ group, key }: Place) => `${group}.${key}`;

  const kindOf = ({ group, key }: Place): Kind =>
    group === "workspaces"
      ? "workspace"
      : key === "vertical" || key === "ultrawide"
        ? key
        : "monitor";

  const placesIn = (group: Group) =>
    Object.entries(config.tiling[group]).map(([key, exception]) => {
      const place = { group, key };
      const { layout, options } = withException(config.tiling, exception);
      const kind = kindOf(place);
      return {
        place,
        id: idOf(place),
        kind,
        exception,
        layout,
        options,
        fields: layoutFields(layout, options),
        area: shapes[kind] ?? WIDE
      };
    });
  let places = $derived([...placesIn("workspaces"), ...placesIn("monitors")]);

  const isTaken = ({ group, key }: Place) => key in config.tiling[group];

  const firstFree = (group: Group) => {
    let number = 1;
    while (isTaken({ group, key: String(number) })) number++;
    return { group, key: String(number) };
  };

  /** Saves what a place has of its own, and takes it away from where it was before. */
  const save = (
    { group, key }: Place,
    exception: Exception | undefined,
    before?: Place
  ) => {
    const tiling: Record<Group, ConfigDocument> = {
      workspaces: {},
      monitors: {}
    };
    if (before) tiling[before.group][before.key] = undefined;
    tiling[group][key] = exception;
    return updateConfig({ tiling });
  };

  const move = (from: Place, to: Place, exception: Exception) => {
    if (idOf(from) === idOf(to)) return true;
    if (isTaken(to)) {
      const kind = kinds.find(({ value }) => value === kindOf(to));
      const name = to.key === kindOf(to) ? "" : ` ${to.key}`;
      problem = `${kind?.label ?? ""}${name} already has a layout.`;
      return false;
    }

    if (save(to, $state.snapshot(exception), from).length > 0) {
      problem = "Monitors are numbered from the left, starting at 1.";
      return false;
    }
    if (opened === idOf(from)) opened = idOf(to);
    problem = "";
    return true;
  };

  const changeKind = (from: Place, kind: Kind, exception: Exception) => {
    const to =
      kind === "workspace"
        ? firstFree("workspaces")
        : kind === "monitor"
          ? firstFree("monitors")
          : { group: "monitors" as const, key: kind };
    move(from, to, exception);
  };

  const keyOf = ({ path }: Field) => path.slice(path.lastIndexOf(".") + 1);

  const read = (source: object, part: Part, field: Field) => {
    const { master, ...rest } = source as { master?: object };
    const values: ConfigDocument = { ...(part === "master" ? master : rest) };
    return values[keyOf(field)];
  };

  /** Sets one of a place's own settings, or with `undefined`, goes back to the default. */
  const change = (
    place: Place,
    { layout }: Exception,
    part: Part,
    field: Field,
    value: unknown
  ) => {
    const changed = { [keyOf(field)]: value };
    // With its layout, because what's stored can be the layout's name alone.
    return save(place, {
      layout,
      ...(part === "master" ? { master: changed } : changed)
    });
  };
</script>

{#snippet layoutIcon(choice: Choice, area: Size)}
  {@const { layout, options } = withException(
    config.tiling,
    choice === "default" ? {} : { layout: choice }
  )}
  <span class="icon">
    {#if layout !== "off"}<TilingPreview {layout} {options} {area} />{/if}
  </span>
{/snippet}

<div class="flex flex-col gap-2">
  {#each places as { place, id, kind, exception, layout, options, fields, area } (id)}
    {@const hasFields = parts.some((part) => fields[part].length > 0)}
    {@const isOpen = hasFields && opened === id}
    <div class="place">
      <div class="flex items-center gap-2">
        <span class="thumb">
          {#if layout !== "off"}<TilingPreview {layout} {options} {area} />{/if}
        </span>
        <Select
          label="Where to use it"
          options={kinds}
          value={kind}
          onchange={(next: Kind) => {
            changeKind(place, next, exception);
          }}
        />
        {#if kind === "workspace" || kind === "monitor"}
          <input
            class="name field-input"
            type="text"
            aria-label={kind === "workspace"
              ? "Workspace name"
              : "Monitor number"}
            spellcheck="false"
            value={place.key}
            onchange={({ currentTarget: input }) => {
              const key = input.value.trim();
              if (!key || !move(place, { ...place, key }, exception)) {
                input.value = place.key;
              }
            }}
          />
        {/if}
        <Select
          label="Layout"
          options={choices}
          value={exception.layout ?? "default"}
          onchange={(next: Choice) => {
            save(place, { layout: next === "default" ? undefined : next });
          }}
        >
          {#snippet icon(choice: Choice)}
            {@render layoutIcon(choice, area)}
          {/snippet}
        </Select>
        <button
          class={["action", isOpen && "on"]}
          aria-label="Settings for this layout"
          aria-expanded={isOpen}
          disabled={!hasFields}
          onclick={() => (opened = isOpen ? "" : id)}
        >
          <SlidersHorizontal />
        </button>
        <button
          class="action remove"
          aria-label="Remove"
          onclick={() => save(place, undefined)}
        >
          <X />
        </button>
      </div>
      <div class={["drawer", isOpen && "open"]} inert={!isOpen}>
        <div class="overflow-hidden">
          <div class="pt-1">
            {#each parts as part (part)}
              {#each fields[part] as field (field.path)}
                {@const own = read(exception, part, field)}
                <SettingField
                  {field}
                  current={read(options, part, field)}
                  save={(value) => change(place, exception, part, field, value)}
                  reset={own === undefined
                    ? undefined
                    : () => change(place, exception, part, field, undefined)}
                />
              {/each}
            {/each}
          </div>
        </div>
      </div>
    </div>
  {/each}
  {#if problem}
    <p class="px-1 text-sm text-zb-icon">{problem}</p>
  {/if}
  <Button
    class="text-[hsl(var(--tone))]"
    callback={() => {
      problem = "";
      save(firstFree("workspaces"), { layout: config.tiling.layout });
    }}
  >
    <Plus />
    <span class="ml-1.5">Add</span>
  </Button>
</div>

<style>
  .place {
    padding: 0.5rem;
    border-radius: var(--control-radius);
    background: hsl(var(--bg));
  }

  .thumb {
    display: grid;
    width: 4.2rem;
    height: 2.4rem;
    flex: none;
    place-items: center;
  }

  .icon {
    display: grid;
    width: 2.2rem;
    height: 1.25rem;
    flex: none;
    place-items: center;
  }

  .name {
    width: 3.6rem;
    height: 2.5rem;
    text-align: center;
  }

  .action {
    display: grid;
    width: 2.5rem;
    height: 2.5rem;
    flex: none;
    place-items: center;
    border-radius: var(--control-radius);
    background: var(--surface-2);
    color: hsl(var(--tone));
    transition:
      background-color var(--transition-duration) var(--spring-out),
      color var(--transition-duration) var(--spring-out),
      scale var(--time-soft) var(--spring-soft);
  }

  .action:hover {
    background: var(--surface-3);
  }

  .action:active {
    scale: 0.92;
  }

  .action.on {
    background: hsl(var(--tone));
    color: hsl(var(--bg));
  }

  .action.remove {
    color: hsl(var(--ws-2));
  }

  .action:disabled {
    background: var(--surface-1);
    color: var(--faint);
    cursor: default;
    scale: none;
  }

  /* A row of a grid can go between nothing and the height of what's in it. */
  .drawer {
    display: grid;
    grid-template-rows: 0fr;
    transition: grid-template-rows var(--time-soft) var(--spring-out);
  }

  .drawer.open {
    grid-template-rows: 1fr;
  }
</style>
