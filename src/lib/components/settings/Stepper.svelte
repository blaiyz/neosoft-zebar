<script lang="ts">
  import Minus from "@lucide/svelte/icons/minus";
  import Plus from "@lucide/svelte/icons/plus";

  type Props = {
    value: number;
    label: string;
    step: number;
    min?: number | undefined;
    max?: number | undefined;
    onchange: (value: number) => void;
  };

  let {
    value,
    label,
    step,
    min = -Infinity,
    max = Infinity,
    onchange
  }: Props = $props();

  // Adding up steps leaves the kind of crumbs that 0.1 + 0.2 does.
  const change = (by: number) => {
    const next = Number((value + by).toFixed(6));
    onchange(Math.max(min, Math.min(max, next)));
  };
</script>

<div class="stepper">
  <button
    aria-label="Less"
    disabled={value <= min}
    onclick={() => {
      change(-step);
    }}
  >
    <Minus />
  </button>
  <input
    class="font-mono"
    type="number"
    aria-label={label}
    {min}
    {max}
    {step}
    {value}
    onchange={({ currentTarget: input }) => {
      onchange(input.valueAsNumber);
    }}
  />
  <button
    aria-label="More"
    disabled={value >= max}
    onclick={() => {
      change(step);
    }}
  >
    <Plus />
  </button>
</div>

<style>
  .stepper {
    display: flex;
    flex: none;
    padding: 0.2rem;
    border-radius: var(--control-radius);
    background: var(--surface-2);
  }

  button {
    display: grid;
    width: 2rem;
    height: 2rem;
    place-items: center;
    border-radius: calc(var(--control-radius) - 0.2rem);
    color: hsl(var(--tone, var(--accent)));
    transition:
      background-color var(--transition-duration) var(--spring-out),
      scale var(--time-soft) var(--spring-soft);
  }

  button:hover {
    background: var(--surface-3);
  }

  button:active {
    scale: 0.9;
  }

  button:disabled {
    background: none;
    color: var(--faint);
    cursor: default;
  }

  input {
    width: 3.2rem;
    appearance: textfield;
    font-size: 0.9rem;
    text-align: center;
  }

  input::-webkit-inner-spin-button {
    appearance: none;
  }
</style>
