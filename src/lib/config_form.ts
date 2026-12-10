import schema from "#static/schema.json";

type Property = {
  type?: string | string[];
  enum?: unknown[];
  description?: string;
  minimum?: number;
  maximum?: number;
  multipleOf?: number;
  properties?: Record<string, Property>;
  /** How the schema writes a setting that can also be `null`. */
  anyOf?: Property[];
};

export type Option = { value: unknown; label: string };

export type Control =
  | { type: "toggle" }
  | { type: "choice"; options: Option[] }
  | {
      type: "number";
      minimum: number | undefined;
      maximum: number | undefined;
      step: number | undefined;
      nullable: boolean;
    }
  | { type: "slider"; minimum: number; maximum: number }
  | { type: "text"; nullable: boolean };

export type Field = {
  path: string;
  label: string;
  description: string;
  control: Control;
};

type Selection = {
  /** Only these keys, in this order. */
  only?: string[];
  skip?: string[];
};

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

const ACRONYMS: Record<string, string> = { cpu: "CPU" };

/** `transitionDuration` becomes `Transition duration`. */
export const toLabel = (key: string) =>
  ACRONYMS[key] ??
  capitalize(key.replace(/[A-Z0-9]+/g, (word) => ` ${word.toLowerCase()}`));

function toOption(value: unknown): Option {
  if (value === true) return { value, label: "On" };
  if (value === false) return { value, label: "Off" };
  return { value, label: capitalize(String(value)) };
}

/** `auto` is a middle way between the other two, so that's where it goes. */
const optionRank = (value: unknown) =>
  value === false ? 2 : value === "auto" ? 1 : 0;

/** The most values a number can have for each of them to get a button. */
const MAX_BUTTONS = 5;

/** A number with a limit on both sides can have something better than a text field. */
function toRange({ type, minimum, maximum }: Property): Control | null {
  if (minimum === undefined || maximum === undefined) return null;

  const count = maximum - minimum + 1;
  if (type === "integer" && count <= MAX_BUTTONS) {
    const values = Array.from({ length: count }, (_, step) => minimum + step);
    return { type: "choice", options: values.map(toOption) };
  }
  // Percentages are the only ones with a range like this.
  return maximum <= 100 && maximum - minimum >= 50
    ? { type: "slider", minimum, maximum }
    : null;
}

/** Lists, and objects with no fixed keys, have no general form and get none here. */
function toControl(property: Property): Control | null {
  if (property.enum) {
    const values = property.enum.toSorted(
      (a, b) => optionRank(a) - optionRank(b)
    );
    return { type: "choice", options: values.map(toOption) };
  }

  const types = [
    property.type,
    ...(property.anyOf ?? []).map(({ type }) => type)
  ]
    .flat()
    .filter((type) => type !== undefined);
  if (types.includes("boolean")) return { type: "toggle" };
  if (types.includes("number") || types.includes("integer")) {
    const range = toRange(property);
    if (range) return range;
    return {
      type: "number",
      minimum: property.minimum,
      maximum: property.maximum,
      step: property.multipleOf,
      nullable: types.includes("null")
    };
  }
  if (types.includes("string")) {
    return { type: "text", nullable: types.includes("null") };
  }
  return null;
}

function propertyAt(path: string) {
  let property = schema as Property;
  for (const key of path.split(".").filter(Boolean)) {
    const child = property.properties?.[key];
    if (!child) throw new Error(`No setting at ${path}`);
    property = child;
  }
  return property;
}

/** The description of a setting or a group of them, from the JSON schema. */
export const descriptionOf = (path: string) =>
  propertyAt(path).description ?? "";

/**
 * The fields of a group of settings, read from the JSON schema. The schema already
 * holds each key's values and description, so a new option has a form as soon as
 * it's in a group that a page shows. An empty path is the top level.
 */
export function fieldsOf(path: string, { only, skip = [] }: Selection = {}) {
  const properties = propertyAt(path).properties ?? {};
  const keys = only ?? Object.keys(properties);

  return keys.flatMap((key): Field | [] => {
    const property = properties[key];
    const control = property && toControl(property);
    if (!control || skip.includes(key)) return [];

    return {
      path: path ? `${path}.${key}` : key,
      label: toLabel(key),
      description: property.description ?? "",
      control
    };
  });
}
