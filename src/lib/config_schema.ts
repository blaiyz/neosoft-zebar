import * as z from "zod";
import { barItems, defaultArrangement, sectionIds } from "./sections.ts";

/** Raised whenever the document changes shape, with a step in `config_migrations.ts`. */
export const CONFIG_VERSION = 3;

/** Each one has a block in `src/themes/presets.css`. */
export const themePresets = [
  "tau",
  "rose-pine",
  "rose-pine-moon",
  "rose-pine-dawn",
  "catppuccin-mocha",
  "catppuccin-macchiato",
  "catppuccin-frappe",
  "catppuccin-latte",
  "nord",
  "material"
] as const;

const section = z
  .literal([true, false, "auto"])
  .default("auto")
  .describe(
    "`true` always shows this section, `false` removes it, and `auto` shows it when there's room."
  );

/** A section that's off until it's turned on. */
const optionalSection = z
  .literal([true, false, "auto"])
  .default(false)
  .describe(
    "`true` always shows this section, `false` removes it, and `auto` shows it when there's room. Off by default."
  );

const highUsage = z
  .number()
  .min(0)
  .max(100)
  .default(80)
  .describe(
    "The usage, in percent, from which the meter has its high usage color."
  );

/**
 * A value that goes into a CSS declaration, which can't end it or start a rule of
 * its own. Anything more is for `theme.customCss`.
 */
const cssValue = () =>
  z.string().regex(/^[^;{}]*$/, "It can't hold `;`, `{` or `}`");

const bar = z
  .object({
    direction: z
      .enum(["top", "bottom", "floating"])
      .default("top")
      .describe(
        [
          "The visual direction of the widget.",
          "`top`- The top of the widget has inverted corner radius, and the bottom has normal corner radius.",
          "`bottom`- The bottom of the widget has inverted corner radius, and the top has normal corner radius.",
          "`floating`- All corners of the widget have normal corner radius."
        ].join("\n\n")
      ),
    gradient: z
      .enum(["top", "bottom", "solid", "disabled"])
      .default("top")
      .describe(
        [
          "The direction of the background gradient.",
          "`top`- From top to transparent bottom.",
          "`bottom`- From bottom to transparent top.",
          "`solid`- Solid color background.",
          "`disabled`- Background color is disabled."
        ].join("\n\n")
      ),
    backgroundSpan: z
      .enum(["groups", "widget"])
      .default("groups")
      .describe(
        [
          "How far the background, gradient or solid, reaches.",
          "`groups`- It ends where the groups do, outer margins included, with the same ends as the groups.",
          "`widget`- It spans the whole widget, with square ends, whatever the margins."
        ].join("\n\n")
      ),
    attachSides: z
      .boolean()
      .default(true)
      .describe(
        [
          "Whether to attach the left and right sides of the widgets or to use smooth corners.",
          "To see the full corners, you must have some margin (`outerMarginLeft` and `outerMarginRight`).",
          "With this off, and `backgroundSpan` set to `groups`, the background has the same rounded ends as the groups."
        ].join("\n\n")
      ),
    outerMarginLeft: cssValue()
      .nullable()
      .default(null)
      .describe(
        "Space between the left edge of the widget and the left group, as a CSS length like `0.5rem`. With `backgroundSpan` set to `groups`, the background ends with the group. Empty uses the theme's margin, which is none."
      ),
    outerMarginRight: cssValue()
      .nullable()
      .default(null)
      .describe(
        "Space between the right edge of the widget and the right group, as a CSS length like `0.5rem`. With `backgroundSpan` set to `groups`, the background ends with the group. Empty uses the theme's margin, which is none."
      ),
    keepMiddleCentered: z
      .boolean()
      .default(true)
      .describe(
        "Whether the middle group stays in the center of the widget when the outer margins differ. Off, it's centered between the margins instead. Keep it on with taskbar integration, so that the middle group lines up with the taskbar's icons."
      ),
    groupPlacement: z
      .enum(["spread", "islands"])
      .default("spread")
      .describe(
        [
          "Where the left, middle and right groups go.",
          "`spread`- The left and right groups are at the ends of the bar, and the middle group is in the middle.",
          "`islands`- All three sit together in the middle, as separate islands `groupGap` apart. With taskbar integration, the middle island is the taskbar's icons with the middle group either side of them. The background still spans the whole bar, so islands look best with `gradient` set to `disabled`."
        ].join("\n\n")
      ),
    groupGap: cssValue()
      .default("5rem")
      .describe(
        "The space between the groups as islands, as a CSS length like `5rem`. With `direction` set to `top` or `bottom`, each group curves out into it by twice the corner radius."
      ),
    backgroundEffect: z
      .enum(["inherit", "acrylic", "blur", "mica"])
      .default("inherit")
      .describe(
        [
          "The background effect to use for the widget.",
          "NOTE: Anything other than inherit needs Zebar 3.2 or later. More details in the README.",
          [
            "`inherit`- Don't change the effect, and use the one defined in zpack.json (probably transparent).",
            "`acrylic`- Use an acrylic background effect. Windows 10, 11.",
            "`blur`- Use a blur background effect. Windows 10, 11.",
            "`mica`- Use a mica background effect. Windows 11 only."
          ].join("\n")
        ].join("\n\n")
      ),
    transitionDuration: z
      .number()
      .min(0)
      .default(400)
      .describe("The duration of transitions (animations) in milliseconds."),
    hoverFade: z
      .enum(["off", "clickthrough", "always"])
      .default("off")
      .describe(
        [
          "Whether the left, middle or right group fades under the pointer, to see what's behind the bar. A group with its flyout open stays as it is, and the background fades with any group that does.",
          "`off`- Nothing fades.",
          "`clickthrough`- Only while click-through is on, which also lets you click what's behind it.",
          "`always`- Whenever the pointer is over it."
        ].join("\n\n")
      ),
    hoverOpacity: z
      .int()
      .min(0)
      .max(100)
      .default(25)
      .describe(
        "How opaque a group is while it's faded by `hoverFade`, in percent."
      ),
    primaryMonitorOnly: z
      .array(z.enum(sectionIds))
      .default(["network", "media", "volume"])
      .describe("Sections that only appear on the primary monitor.")
  })
  .prefault({});

const theme = z
  .object({
    preset: z
      .enum(themePresets)
      .default("tau")
      .describe("The color preset the bar starts from."),
    colors: z
      .record(
        z.string().regex(/^[\w-]+$/, "Only a color's name, like `accent`"),
        cssValue()
      )
      .default({})
      .describe(
        'Overrides for individual colors, as HSL without commas, or another color as `var(--name)`. For example `{ "accent": "300 100% 50%", "cpu": "var(--ws-2)" }`. See the README for the names.'
      ),
    fontFamily: cssValue()
      .nullable()
      .default(null)
      .describe(
        "The font of the bar, as a CSS font family. Figtree is bundled as `Figtree Variable`, and `null` uses it."
      ),
    fontSize: cssValue()
      .default("14px")
      .describe(
        "The font size. Every part of the bar is sized from it, so to scale the bar, change this and the height in `zpack.json` together."
      ),
    radius: cssValue().default("20px").describe("The corner radius."),
    customCss: z
      .string()
      .default("")
      .describe(
        "CSS added after the theme, which can override anything. A `custom.css` file beside this one sets it too, which is easier for more than a few lines."
      )
  })
  .prefault({});

const sections = z
  .object({
    settings: z
      .boolean()
      .default(true)
      .describe(
        "Whether the bar has a button for the settings window, which Zebar's tray menu opens too."
      ),
    power: section,
    heart: section,
    cpu: section,
    memory: section,
    disk: optionalSection,
    battery: section,
    network: z
      .literal([true, false, "auto", "interface", "statistics"])
      .default("auto")
      .describe(
        "Like the other sections, with `interface` to only show the connection and `statistics` to only show the transfer rates."
      ),
    media: section,
    tray: z
      .literal([true, false, "auto"])
      .default(false)
      .describe(
        "The system tray, with its pinned icons in the bar. Off by default, because on Windows 10 the tray provider can break the native system tray until Explorer restarts. Turning it off stops the provider, which gives the native tray back, but Zebar can only start it once each time it runs, so turning it on again needs a restart of Zebar."
      ),
    keyboard: optionalSection,
    volume: section,
    weather: section,
    clock: z.boolean().default(true)
  })
  .prefault({});

const arrangedItems = (group: keyof typeof defaultArrangement) =>
  z.array(z.enum(barItems)).default(() => [...defaultArrangement[group]]);

const arrangement = z
  .object({
    left: arrangedItems("left"),
    middle: arrangedItems("middle"),
    right: arrangedItems("right")
  })
  .prefault({})
  .describe(
    [
      "Which group of the bar each item is in, in order. The items are `buttons` (the settings, power and heart buttons, which move together), `workspaces`, `taskbar` (the room kept for the taskbar's window icons, which only takes effect with taskbar integration) and every other section by name.",
      "The middle group is centred. With taskbar integration, `taskbar` stays in the centre, and what's before and after it in `middle` sits on either side of it. An item left out goes back to the end of the group it starts in, and `taskbar` can only be in `middle`."
    ].join("\n\n")
  );

const workspaces = z
  .object({
    style: z
      .enum(["keys", "track", "string", "solid"])
      .default("keys")
      .describe(
        "How workspaces look. `keys` are tinted buttons with a ring around the current one, `track` is one groove with a bead across it, `string` shrinks the others to dots, and `solid` fills the current one with its color."
      ),
    thinButtons: z
      .literal([true, false, "auto"])
      .default("auto")
      .describe(
        "Whether workspace buttons are thin. `auto` makes them thin when space runs out."
      ),
    scrollToSwitch: z
      .boolean()
      .default(true)
      .describe(
        "Whether scrolling over the workspaces goes to the next or previous one."
      ),
    dimEmpty: z
      .boolean()
      .default(true)
      .describe(
        "Whether workspaces with no windows are dimmed. Only those that GlazeWM keeps alive can be empty without being shown."
      ),
    showIcons: z
      .boolean()
      .default(true)
      .describe(
        "Whether the icons of the current workspace's windows show beside the workspaces."
      ),
    clickToFocus: z
      .boolean()
      .default(true)
      .describe("Whether clicking a window's icon focuses that window."),
    showLayout: z
      .boolean()
      .default(true)
      .describe(
        "Whether a small map of the current workspace's windows shows beside the workspaces while auto tiling is on. Click it to change the layout, scroll over it to switch to the next one, or shift+click it to put back windows you moved."
      ),
    showPaused: z
      .boolean()
      .default(true)
      .describe(
        "Whether an icon shows while GlazeWM is paused with `wm-toggle-pause`."
      )
  })
  .prefault({});

const power = z
  .object({
    delay: z
      .int()
      .min(0)
      // The most `shutdown /t` accepts, which is ten years.
      .max(315_360_000)
      .default(60)
      .describe(
        "How many seconds Windows waits before shutting down or restarting, so you can still cancel it. `0` doesn't wait."
      )
  })
  .prefault({});

const cpu = z.object({ highUsage }).prefault({});

const memory = z.object({ highUsage }).prefault({});

const disk = z
  .object({
    mountPoint: z
      .string()
      .default("C:\\")
      .describe(
        "The drive the meter shows, as Windows names it, like `C:\\`. The System flyout lists every drive."
      ),
    highUsage: highUsage.default(90)
  })
  .prefault({});

const battery = z
  .object({
    midCharge: z
      .number()
      .min(0)
      .max(100)
      .default(50)
      .describe(
        "The charge, in percent, at or below which the meter turns its middle color."
      ),
    lowCharge: z
      .number()
      .min(0)
      .max(100)
      .default(20)
      .describe(
        "The charge, in percent, at or below which the meter turns its low color."
      )
  })
  .prefault({});

const network = z
  .object({
    units: z
      .enum(["bytes", "bits"])
      .default("bytes")
      .describe(
        "Whether rates are in bytes, like `2.93 MiB/s`, or bits, like `24.6 Mb/s`."
      ),
    graph: z
      .literal([true, false, "auto"])
      .default("auto")
      .describe(
        "A graph of the last minute of traffic beside the rates. `auto` shows it when there's room."
      ),
    dimBelow: z
      .number()
      .min(0)
      .default(4)
      .describe(
        "Rates below this many KiB/s are dimmed, so the section is calm when little is moving. `0` never dims them."
      )
  })
  .prefault({});

const volume = z
  .object({
    scrollStep: z
      .number()
      .min(1)
      .max(100)
      .default(5)
      .describe(
        "How much, in percent, one step of the mouse wheel over the volume changes it."
      ),
    micIndicator: z
      .boolean()
      .default(false)
      .describe(
        "Whether a crossed-out microphone shows beside the volume while the default microphone is muted."
      )
  })
  .prefault({});

const keyboard = z
  .object({
    format: z
      .enum(["language", "layout"])
      .default("language")
      .describe(
        "`language` shows the layout's language in two letters, like `EN`, and `layout` its whole name, like `en-US`."
      )
  })
  .prefault({});

const media = z
  .object({
    style: z
      .enum(["pill", "tucked", "capsule", "modern"])
      .default("pill")
      .describe(
        "How the media controls look. `pill` puts them in a pill with progress around play, `tucked` keeps back and next hidden until hovered, `capsule` puts them in a capsule that fills as the track plays, and `modern` shows only the title until hovered, when the controls slide in and the time takes the title's place."
      ),
    equalizer: z
      .boolean()
      .default(false)
      .describe("Whether bars that move while it plays show before the title."),
    appIcon: z
      .boolean()
      .default(true)
      .describe(
        "Whether the icon of the app that's playing shows before the title."
      ),
    titleOpensFlyout: z
      .boolean()
      .default(true)
      .describe(
        "Whether clicking the title opens the Media flyout, with the artist and every player. Off, it plays and pauses."
      ),
    scrollSessions: z
      .boolean()
      .default(true)
      .describe(
        "Whether scrolling over the media section switches between players, when more than one has something to play."
      ),
    progressWave: z
      .boolean()
      .default(false)
      .describe(
        "Whether the progress bar in the Media flyout is a wave that flows back from the playhead while the track plays. Off, it's a plain bar."
      )
  })
  .prefault({});

const weather = z
  .object({
    unit: z
      .enum(["celsius", "fahrenheit"])
      .default("celsius")
      .describe(
        "The unit of the temperature. Clicking the weather switches it."
      )
  })
  .prefault({});

const clock = z
  .object({
    use24h: z
      .literal([true, false, "auto"])
      .default("auto")
      .describe("Whether to use a 24-hour clock. `auto` follows the system."),
    showSeconds: z.boolean().default(false),
    fullDate: z
      .literal([true, false, "auto", "preferred"])
      .default("auto")
      .describe(
        [
          "Whether to show the full date beside the time. Right-clicking the clock switches it between `preferred` and `false`.",
          "`auto`- It's the first thing to go when space runs out.",
          "`preferred`- Other sections give way to it, and it only goes if they can't make enough room.",
          "`true`- It always shows.",
          "`false`- It never shows."
        ].join("\n\n")
      ),
    dot: z
      .enum(["none", "before", "after", "both"])
      .default("before")
      .describe(
        "Where the clock has a dot beside it, to set it apart from what's next to it."
      )
  })
  .prefault({});

const tray = z
  .object({
    pinned: z
      .array(z.string())
      .default([])
      .describe("The tray icons shown in the bar, in their order."),
    order: z
      .array(z.string())
      .default([])
      .describe("The order of the tray icons. Dragging them sets it."),
    invertIcons: z
      .boolean()
      .default(false)
      .describe(
        "Inverts the tray icons, for monochrome icons that are hard to see on a light theme."
      )
  })
  .prefault({});

export const tilingLayouts = [
  "dwindle",
  "spiral",
  "master",
  "center",
  "columns",
  "rows",
  "grid",
  "smart"
] as const;

const layoutOrOff = z.enum([...tilingLayouts, "off"]);

const splitByRatio = z.boolean();
const minAspectRatio = z.number().min(0.1).max(10).multipleOf(0.1);
const masterSide = z.enum(["auto", "left", "right", "top", "bottom"]);
/** The smallest and biggest share of the screen for the master window, in percent. */
export const masterSizes = { min: 10, max: 90 };
const masterSize = z.int().min(masterSizes.min).max(masterSizes.max);
const masterCount = z.int().min(1).max(5);
const newWindows = z.enum(["last", "focused", "first"]);
const forceLayout = z.boolean();

const tilingException = z.object({
  layout: layoutOrOff.optional(),
  splitByRatio: splitByRatio.optional(),
  minAspectRatio: minAspectRatio.optional(),
  master: z
    .object({
      side: masterSide.optional(),
      size: masterSize.optional(),
      count: masterCount.optional()
    })
    .optional(),
  newWindows: newWindows.optional(),
  forceLayout: forceLayout.optional()
});

/** The name of a layout alone is short for one with no settings of its own. */
const layoutOrException = z.union([
  layoutOrOff.transform((layout): z.infer<typeof tilingException> => ({
    layout
  })),
  tilingException
]);

const tiling = z
  .object({
    layout: z
      .enum(tilingLayouts)
      .default("dwindle")
      .describe(
        [
          "The layout to use on all workspaces, unless `workspaces` or `monitors` sets a different one.",
          "`dwindle`- Each window splits the space that's left, towards the bottom right corner.",
          "`spiral`- Like dwindle, but the windows go around in a spiral.",
          "`master`- One big master window on one side, and the rest stacked next to it.",
          "`center`- The master window in the middle, with the rest on both of its sides.",
          "`columns`- All windows side by side.",
          "`rows`- All windows on top of each other.",
          "`grid`- Even rows, with whatever's left over in the last one.",
          "`smart`- New windows split the focused window, based on its aspect ratio."
        ].join("\n\n")
      ),
    workspaces: z
      .record(z.string(), layoutOrException)
      .default({})
      .describe(
        'Layouts for specific workspaces, by their name in the GlazeWM config. `off` turns off auto tiling there. Instead of only a name, a layout can also have its own `splitByRatio`, `minAspectRatio`, `master`, `newWindows` and `forceLayout`, and uses the settings here for the ones it leaves out. For example `{ "4": "columns", "5": { "layout": "master", "master": { "size": 70 } } }`.'
      ),
    monitors: z
      .record(
        z
          .string()
          .regex(
            /^(vertical|ultrawide|[1-9]\d*)$/,
            "Only `vertical`, `ultrawide` or a monitor's number"
          ),
        layoutOrException
      )
      .default({})
      .describe(
        'Layouts for specific monitors. `vertical` is for all monitors that are taller than they are wide, `ultrawide` is for monitors that are at least twice as wide as they are tall, and a number is for a single monitor, counted from the left. For example `{ "vertical": "rows", "2": "grid" }`. If a monitor has a layout for both its number and its shape, the one for its number is used. If a workspace has its own layout, that one is used instead.'
      ),
    splitByRatio: splitByRatio
      .default(true)
      .describe(
        "Whether dwindle and spiral split windows based on their aspect ratio. On vertical monitors, this gives you a few rows before windows get split side by side. If disabled, the direction alternates with every window."
      ),
    minAspectRatio: minAspectRatio
      .default(1.4)
      .describe(
        "Windows wider than this get split side by side, and the rest get split into top and bottom."
      ),
    master: z
      .object({
        side: masterSide
          .default("auto")
          .describe(
            "Where to put the master window in master stack. Auto uses the left side, or the top on vertical monitors."
          ),
        size: masterSize
          .default(55)
          .describe(
            "How much of the screen the master window takes up, in percent."
          ),
        count: masterCount.default(1).describe("The number of master windows.")
      })
      .prefault({}),
    newWindows: newWindows
      .default("last")
      .describe(
        "Where to place new windows: after all the others, after the focused window, or before all the others. Smart split always places them next to the focused window."
      ),
    forceLayout: forceLayout
      .default(false)
      .describe(
        "Always keep the layout. Windows you move or resize go back to their place. If disabled, they stay how you left them."
      )
  })
  .prefault({});

const windowSelection = z.enum(["workspace", "monitor", "all"]);

const taskbarIntegration = z
  .object({
    enabled: z
      .boolean()
      .default(false)
      .describe("Whether to integrate with the windows taskbar."),
    extraIcons: z
      .number()
      .default(0)
      .describe(
        "The number of additional icons that appear in the taskbar on the primary monitor (like windows logo or search)."
      ),
    secondaryExtraIcons: z
      .number()
      .nullable()
      .default(null)
      .describe(
        "The number of additional icons that appear in the taskbar on other monitors. Empty uses `extraIcons`."
      ),
    primaryMonitorSelection: windowSelection
      .default("all")
      .describe(
        "Which windows to include in the number of taskbar icons on the primary monitor."
      ),
    secondaryMonitorSelection: windowSelection
      .default("monitor")
      .describe(
        "Which windows to include in the number of taskbar icons on other monitors."
      ),
    iconWidth: cssValue()
      .default("50px")
      .describe("The width of one taskbar icon."),
    marginLeft: cssValue()
      .default("1rem")
      .describe(
        "Space to keep clear at the left end of the bar on the primary monitor."
      ),
    marginRight: cssValue()
      .default("1rem")
      .describe(
        "Space to keep clear at the right end of the bar on the primary monitor."
      ),
    secondaryMarginLeft: cssValue()
      .default("1rem")
      .describe(
        "Space to keep clear at the left end of the bar on other monitors."
      ),
    secondaryMarginRight: cssValue()
      .default("1rem")
      .describe(
        "Space to keep clear at the right end of the bar on other monitors."
      )
  })
  .prefault({});

const performance = z
  .object({
    animations: z
      .enum(["all", "interactive", "none"])
      .default("interactive")
      .describe(
        [
          "Which animations run. Fewer animations take less CPU and GPU, which matters for something that's always on screen.",
          "`all`- Everything animates.",
          "`interactive`- Only what you do animates: hovering and clicking the bar, its flyouts and settings, and switching windows and workspaces in GlazeWM. Otherwise new readings, like CPU and memory, change without easing, the equalizer rests, and a media title too long to fit scrolls through once when the track changes.",
          "`none`- Nothing animates."
        ].join("\n\n")
      ),
    keepFlyoutsReady: z
      .boolean()
      .default(true)
      .describe(
        "Whether the flyout window keeps running in the background, so that flyouts open at once. Off, the first flyout starts it, which takes about a second, and it closes a minute after the last flyout closes, which saves around 40 MB of memory in between."
      )
  })
  .prefault({});

/** In milliseconds. Zebar takes a whole number, and spins on 0. */
const interval = (fallback: number) => z.int().min(100).default(fallback);

const refreshIntervals = z
  .object({
    cpu: interval(2000),
    memory: interval(5000),
    battery: interval(60000),
    weather: interval(900000),
    network: interval(2000),
    disk: interval(60000),
    keyboard: interval(1000)
  })
  .prefault({});

const providers = z
  .object({
    refreshIntervals: refreshIntervals.describe(
      "The refresh intervals for some providers, in milliseconds (at least 100)."
    ),
    logErrors: z
      .boolean()
      .default(false)
      .describe("Whether to log provider errors to the console.")
  })
  .prefault({});

/**
 * Every setting, with its default. Every key has a default, so a partial document
 * is valid, and unknown keys are dropped rather than rejected. The descriptions
 * become the editor hints in `schema.json`.
 */
export const configSchema = z.object({
  version: z
    .number()
    .default(CONFIG_VERSION)
    .describe("The format of this file. Older formats are upgraded on import."),
  bar,
  theme,
  sections,
  arrangement,
  workspaces,
  power,
  cpu,
  memory,
  disk,
  battery,
  network,
  media,
  volume,
  keyboard,
  weather,
  clock,
  tray,
  autoTiling: z
    .boolean()
    .default(false)
    .describe(
      "Automatically arrange windows into a layout. Only works with GlazeWM."
    ),
  tiling: tiling.describe(
    "Options for the built-in automatic tiling, like which layout each workspace uses."
  ),
  clickThroughByDefault: z
    .boolean()
    .default(false)
    .describe("Enable click-through by default."),
  clickThroughHidesButtons: z
    .boolean()
    .default(true)
    .describe(
      "Whether the settings, power and heart buttons, and the media controls' Previous and Next, hide while click-through is on, as they can't be clicked then."
    ),
  performance,
  taskbarIntegration: taskbarIntegration.describe(
    [
      "Experimental. Leaves room in the middle of the bar for the Windows taskbar's icons, so the taskbar can sit over the bar.",
      "The taskbar has to be set up for it first, and the sizes and margins below take some tweaking until the icons line up. See Taskbar Integration in the README for how."
    ].join("\n\n")
  ),
  providers: providers.describe(
    "Options for the providers, including refresh intervals and error logging."
  )
});

export type Config = z.infer<typeof configSchema>;
export type AttachmentDirection = Config["bar"]["direction"];
export type BackgroundEffect = Config["bar"]["backgroundEffect"];
export type Bar = Config["bar"];
export type MediaStyle = Config["media"]["style"];
export type TaskbarIntegration = Config["taskbarIntegration"];
export type Theme = Config["theme"];
export type WorkspaceStyle = Config["workspaces"]["style"];

export const defaultConfig = configSchema.parse({});
