<script lang="ts">
  import { fieldsOf } from "#lib/config_form.ts";
  import { config } from "#lib/state/config.svelte.ts";
  import { withException } from "#lib/tiling/layouts.ts";
  import SettingsGroup from "./SettingsGroup.svelte";
  import { layoutFields } from "./tiling_fields.ts";
  import TilingLayoutPicker from "./TilingLayoutPicker.svelte";
  import TilingOverrides from "./TilingOverrides.svelte";

  let fields = $derived(
    layoutFields(config.tiling.layout, withException(config.tiling).options)
  );
</script>

<SettingsGroup title="Tiling" fields={fieldsOf("", { only: ["autoTiling"] })} />
<SettingsGroup
  title="Default layout"
  description="The layout to use on all workspaces, unless you set a different one below."
>
  <TilingLayoutPicker />
</SettingsGroup>
{#if fields.master.length > 0}
  <SettingsGroup title="Master window" fields={fields.master} />
{/if}
{#if fields.splitting.length > 0}
  <SettingsGroup title="Splitting" fields={fields.splitting} />
{/if}
<SettingsGroup
  title="Windows"
  fields={fieldsOf("tiling", { only: ["newWindows", "forceLayout"] })}
/>
<SettingsGroup
  title="Other layouts"
  description="Use a different layout on specific workspaces or monitors, with its own settings if you want. If both a workspace and its monitor have one, the workspace's is used, and a monitor's number comes before its shape. Monitors are numbered from the left, starting at 1."
>
  <TilingOverrides />
</SettingsGroup>
