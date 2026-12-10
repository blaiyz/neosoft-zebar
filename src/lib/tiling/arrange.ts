/**
 * Works out the commands that turn a workspace into a layout. GlazeWM can only move a
 * window one step at a time, so a plan is made by trying steps on a model of the
 * workspace, and the shortest one wins, since every step shows on the screen.
 */
import { isSplit, type Plan, type PlanSplit } from "./layouts.ts";
import {
  isLeaf,
  leavesOf,
  otherAxis,
  type Axis,
  type Leaf,
  type Side,
  type Split,
  type Tree,
  type TreeNode
} from "./tree.ts";

/** Far more steps than any layout takes, in case a plan goes around in circles. */
const MAX_STEPS = 200;
/** How far a share can be off, as GlazeWM only takes whole percents. */
const SIZE_TOLERANCE = 0.011;

const AXES: Axis[] = ["horizontal", "vertical"];

type Step = (tree: Tree) => boolean;

const windowsOf = <T>(plan: Plan<T>): T[] =>
  isSplit(plan) ? plan.children.flatMap(windowsOf) : [plan];

/** Looks through the splits that only hold one thing. */
function unwrap(node: TreeNode): TreeNode {
  const [only] = isLeaf(node) ? [] : node.children;
  return only && !isLeaf(node) && node.children.length === 1
    ? unwrap(only)
    : node;
}

/** The children of a split as they show on the screen, where nested splits can't be told apart. */
const itemsOf = (split: Split, axis = split.axis): TreeNode[] =>
  split.children
    .map(unwrap)
    .flatMap((child) =>
      !isLeaf(child) && child.axis === axis ? itemsOf(child, axis) : [child]
    );

/** The whole workspace, without splits around it that only hold one thing. */
function rootOf(tree: Tree) {
  const root = unwrap(tree.root);
  return isLeaf(root) ? tree.root : root;
}

/** The pairs of splits in a tree and a plan that match, or `null` if any don't. */
function pairUp<T>(
  node: TreeNode,
  plan: Plan<T>,
  isSame: (id: string, window: T) => boolean
): [Split, PlanSplit<T>][] | null {
  if (isLeaf(node) || !isSplit(plan)) {
    return isLeaf(node) && !isSplit(plan) && isSame(node.id, plan) ? [] : null;
  }

  const items = itemsOf(node);
  if (node.axis !== plan.axis || items.length !== plan.children.length) {
    return null;
  }
  const pairs: [Split, PlanSplit<T>][] = [[node, plan]];
  for (const [index, child] of plan.children.entries()) {
    const nested = pairUp(items[index] as TreeNode, child, isSame);
    if (!nested) return null;
    pairs.push(...nested);
  }
  return pairs;
}

export const matches = (tree: Tree, plan: Plan<string>) =>
  pairUp(unwrap(tree.root), plan, (id, window) => id === window) !== null;

/**
 * The windows of a workspace in the order of a plan made of their positions, or `null`
 * if the workspace doesn't have the plan's shape.
 */
export function readOrder(tree: Tree, plan: Plan<number>): string[] | null {
  if (!pairUp(unwrap(tree.root), plan, () => true)) return null;

  const order: string[] = [];
  const leaves = leavesOf(tree.root);
  for (const [index, position] of windowsOf(plan).entries()) {
    order[position] = (leaves[index] as TreeNode & { id: string }).id;
  }
  return order;
}

const isAlone = (node: TreeNode) =>
  node.parent?.parent != null && node.parent.children.length === 1;

/**
 * Takes a window that's alone in a split inside another one out of the inner one.
 * GlazeWM would leave the outer one behind empty once the window is gone.
 */
function loosen(tree: Tree, leaf: Leaf) {
  while (leaf.parent && isAlone(leaf) && isAlone(leaf.parent)) {
    tree.aim(leaf.id, otherAxis(leaf.parent.axis));
  }
}

/** Moves a window one step, without leaving an empty split behind or changing the focus. */
function shift(tree: Tree, id: string, axis: Axis, side: Side) {
  const { focused } = tree;
  const leaf = tree.find(id);
  if (leaf) loosen(tree, leaf);
  const isMoved = tree.move(id, axis, side);
  if (isMoved && focused) tree.refocus(focused.id);
  return isMoved;
}

/** The first step that brings a split closer to its plan, or `null` if it's there. */
function nextStep(split: Split, plan: PlanSplit<string>): Step | null {
  const { axis } = plan;
  const items = itemsOf(split, axis);
  const move =
    (id: string, side: Side): Step =>
    (tree) =>
      shift(tree, id, axis, side);

  for (const [index, child] of plan.children.entries()) {
    const item = items[index];
    if (!item) return null;

    if (!isSplit(child)) {
      if (isLeaf(item) && item.id === child) continue;
      return move(child, "start");
    }

    const members = new Set(windowsOf(child));
    const isMember = ({ id }: { id: string }) => members.has(id);
    const isWhole = (node: TreeNode) => {
      const leaves = leavesOf(node);
      return leaves.length === members.size && leaves.every(isMember);
    };
    if (isWhole(item)) continue;

    // The split that already holds most of them takes in the rest.
    const excess = (node: TreeNode) => {
      const leaves = leavesOf(node);
      return leaves.length - 2 * leaves.filter(isMember).length;
    };
    const [host] = items
      .slice(index)
      .filter(
        (node) =>
          excess(node) < 0 && (!isLeaf(node) || node.parent?.axis !== axis)
      )
      .sort((a, b) => excess(a) - excess(b));

    if (!host) {
      const [first] = members;
      if (isLeaf(item) && isMember(item)) {
        return (tree) => {
          tree.aim(item.id, otherAxis(axis));
          return true;
        };
      }
      const nearest = items.slice(index).flatMap(leavesOf).find(isMember);
      return move(nearest?.id ?? (first as string), "start");
    }

    const stranger = leavesOf(host).findLast((leaf) => !isMember(leaf));
    if (stranger) return move(stranger.id, "end");

    const position = items.indexOf(host);
    if (position > index) {
      const before = leavesOf(items[position - 1] as TreeNode).at(-1);
      return before ? move(before.id, "end") : null;
    }
    const missing = items
      .slice(index + 1)
      .flatMap(leavesOf)
      .find(isMember);
    return missing ? move(missing.id, "start") : null;
  }

  for (const [index, child] of plan.children.entries()) {
    const item = items[index];
    if (!item || isLeaf(item) || !isSplit(child)) continue;
    const step = nextStep(item, child);
    if (step) return step;
  }
  return null;
}

/** Moves the windows of a tree to where the plan has them, if there's a way. */
function follow(tree: Tree, plan: Plan<string>, turn?: Step) {
  if (!isSplit(plan)) return matches(tree, plan);
  if (turn && !turn(tree)) return false;

  while (tree.commands.length < MAX_STEPS) {
    if (matches(tree, plan)) return true;

    const root = rootOf(tree);
    // One move across its direction turns a whole workspace around.
    const step: Step | null =
      root.axis === plan.axis
        ? nextStep(root, plan)
        : (tried) =>
            shift(tried, windowsOf(plan)[0] as string, plan.axis, "start");
    if (!step?.(tree)) return false;
  }
  return false;
}

/** How many splits in a node only hold another split. */
const countNested = (node: TreeNode): number =>
  isLeaf(node)
    ? 0
    : node.children.reduce(
        (sum, child) => sum + countNested(child),
        node.children.length === 1 && !node.children.some(isLeaf) ? 1 : 0
      );

/** What an arrangement takes, counting what it leaves for later ones to deal with. */
const costOf = ({ commands, root }: Tree) =>
  commands.length + countNested(root);

/**
 * Arranges the windows of a tree as planned. It returns the changed copy, with the
 * commands that were needed, or `null` if it found no way to do it.
 */
export function arrange(tree: Tree, plan: Plan<string>): Tree | null {
  const starts: (Step | undefined)[] = [undefined];
  if (isSplit(plan) && rootOf(tree).axis !== plan.axis) {
    for (const id of windowsOf(plan)) {
      for (const side of ["start", "end"] as const) {
        starts.push((tried) => shift(tried, id, plan.axis, side));
      }
    }
  }

  let best: Tree | null = null;
  for (const start of starts) {
    const tried = tree.clone();
    if (!follow(tried, plan, start)) continue;
    if (!best || costOf(tried) < costOf(best)) best = tried;
  }
  return best;
}

/** The shares in a tree that has a plan's shape, by the place and direction of each split. */
export type Shares = Map<string, number[]>;

function pathsOf(plan: Plan<string>, path = ""): [string, PlanSplit<string>][] {
  if (!isSplit(plan)) return [];
  const here = path + plan.axis;
  return [
    [here, plan],
    ...plan.children.flatMap((child, index) =>
      pathsOf(child, `${here}/${String(index)}/`)
    )
  ];
}

/** An item's share of a split, where there may be more splits in between. */
function shareOf(item: TreeNode, split: Split) {
  let share = 1;
  for (let node = item; node !== split; node = node.parent as Split) {
    share *= node.size;
  }
  return share;
}

export function readShares(tree: Tree, plan: Plan<string>): Shares {
  const pairs = pairUp(unwrap(tree.root), plan, (id, window) => id === window);
  const splits = new Map(pairs?.map(([split, planned]) => [planned, split]));
  return new Map(
    pathsOf(plan).flatMap(([path, planned]) => {
      const split = splits.get(planned);
      return split
        ? [[path, itemsOf(split).map((item) => shareOf(item, split))]]
        : [];
    })
  );
}

/** A split inside another one of the same direction, which looks like one split but sizes its windows apart. */
function findNested(split: Split, axis = split.axis): Split | undefined {
  for (const child of split.children.map(unwrap)) {
    if (isLeaf(child)) continue;
    const nested = child.axis === axis ? child : findNested(child);
    if (nested) return nested;
  }
  return undefined;
}

/** Moves windows out of nested splits that a plan has as one, keeping their order. */
function straighten(tree: Tree, plan: Plan<string>) {
  for (;;) {
    const nested = findNested(rootOf(tree));
    const [first] = nested?.children ?? [];
    const last = nested?.children.at(-1);
    if (!nested || !first || !last) return;

    const [node, side] = isLeaf(first)
      ? ([first, "start"] as const)
      : ([last, "end"] as const);
    if (!isLeaf(node)) return;
    const tried = tree.clone();
    if (!shift(tried, node.id, nested.axis, side) || !matches(tried, plan))
      return;
    shift(tree, node.id, nested.axis, side);
  }
}

/**
 * Gives each window in a tree that has a plan's shape its share: the one in `kept` if
 * there is one, and the plan's otherwise.
 */
export function resize(tree: Tree, plan: Plan<string>, kept: Shares) {
  straighten(tree, plan);
  const pairs =
    pairUp(unwrap(tree.root), plan, (id, window) => id === window) ?? [];
  const paths = new Map(pathsOf(plan).map(([path, split]) => [split, path]));

  for (const [split, planned] of pairs) {
    const saved = kept.get(paths.get(planned) ?? "");
    const wanted =
      saved?.length === planned.sizes.length ? saved : planned.sizes;
    const isRight = ({ size }: TreeNode, index: number) =>
      Math.abs(size - (wanted[index] ?? size)) < SIZE_TOLERANCE;
    if (split.children.every(isRight)) continue;

    // Resizing one shrinks or grows the others in proportion, so each is set against
    // the first, and stays right while the ones after it are. One that's in too many
    // splits to be resized goes first.
    const [first, ...others] = split.children
      .map((child, index) => ({ child, share: wanted[index] ?? 0 }))
      .sort(
        (a, b) =>
          Number(tree.canResize(a.child)) - Number(tree.canResize(b.child))
      );
    if (!first) continue;
    for (const { child, share } of others) {
      const ratio = share / first.share;
      const base = first.child.size / (1 - child.size);
      tree.resize(child, (ratio * base) / (1 + ratio * base));
    }
  }
}

/**
 * Takes windows out of the splits they're alone in, as moving another window towards
 * such a split puts it inside, when it should have swapped places. The focused window
 * stays in one, which is where the next window opens.
 */
export function tidy(tree: Tree) {
  const { focused } = tree;
  for (const leaf of leavesOf(tree.root)) {
    loosen(tree, leaf);
    if (leaf !== focused && leaf.parent && isAlone(leaf)) {
      tree.aim(leaf.id, otherAxis(leaf.parent.axis));
    }
  }
}

const NEXT = "next";

/** Sets where the next window opens, so that it takes the fewest moves to place. */
export function aimAhead(tree: Tree, planWith: (next: string) => Plan<string>) {
  const { focused } = tree;
  if (!focused) return;

  const plan = planWith(NEXT);
  const cost = (axis?: Axis) => {
    const tried = tree.clone();
    if (axis) tried.aim(focused.id, axis);
    tried.open(NEXT);
    const before = tried.commands.length;
    const result = arrange(tried, plan);
    return result ? result.commands.length + before / 2 : Infinity;
  };

  const now = cost();
  if (now === 0) return;
  const [best] = AXES.map((axis) => ({ axis, cost: cost(axis) })).sort(
    (a, b) => a.cost - b.cost
  );
  if (best && best.cost < now) tree.aim(focused.id, best.axis);
}
