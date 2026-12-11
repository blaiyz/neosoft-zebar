import { fieldsOf } from "#lib/config_form.ts";
import {
  isFixed,
  settingsOf,
  type Layout,
  type Options
} from "#lib/tiling/layouts.ts";

/** The settings that make a difference to a layout, in the groups they're in. */
export function layoutFields(layout: Layout | "off", options: Options) {
  const { splitting, master } = settingsOf(layout, options);
  const windows = isFixed(layout) ? ["newWindows", "forceLayout"] : [];

  return {
    splitting: fieldsOf("tiling", { only: splitting }),
    master: fieldsOf("tiling.master", { only: master }),
    windows: fieldsOf("tiling", { only: windows })
  };
}
