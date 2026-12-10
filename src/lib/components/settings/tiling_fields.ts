import { fieldsOf } from "#lib/config_form.ts";
import type { Layout, Options } from "#lib/tiling/layouts.ts";

/** The settings that make a difference to a layout, in the groups they're in. */
export function layoutFields(
  layout: Layout | "off",
  { splitByRatio }: Options
) {
  const dwindles = layout === "dwindle" || layout === "spiral";
  const splitting = [
    ...(dwindles ? ["splitByRatio"] : []),
    ...((dwindles && splitByRatio) || layout === "smart"
      ? ["minAspectRatio"]
      : [])
  ];
  const master = [
    ...(layout === "master" ? ["side"] : []),
    ...(layout === "master" || layout === "center" ? ["size", "count"] : [])
  ];

  const windows =
    layout === "smart" || layout === "off" ? [] : ["newWindows", "forceLayout"];

  return {
    splitting: fieldsOf("tiling", { only: splitting }),
    master: fieldsOf("tiling.master", { only: master }),
    windows: fieldsOf("tiling", { only: windows })
  };
}
