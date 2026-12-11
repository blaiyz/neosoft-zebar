/**
 * A model of how GlazeWM arranges the tiling windows of a workspace, which predicts
 * what its commands do. It follows `packages/wm/src/commands/container/` and
 * `commands/window/move_window_in_direction.rs` in the source of GlazeWM v3.10.0, down
 * to the order windows were focused in, since that decides where a moved window lands.
 */
import {
  ContainerType,
  TilingDirection,
  WindowType,
  type Workspace
} from "glazewm";

export type Axis = "horizontal" | "vertical";
/** Towards the start or the end of an axis: left or right, up or down. */
export type Side = "start" | "end";

export type Leaf = { id: string; size: number; parent: Split | null };
export type Split = {
  axis: Axis;
  /** Its share of its parent, from 0 to 1. */
  size: number;
  parent: Split | null;
  children: TreeNode[];
  /** The children, starting with the one that had focus last. */
  focusOrder: TreeNode[];
};
export type TreeNode = Leaf | Split;

/** A GlazeWM command and the window it's for. */
export type Command = { id: string; text: string };

/** GlazeWM never makes a window smaller than this share of its parent. */
const MIN_SIZE = 0.01;

const DIRECTIONS = {
  horizontal: { start: "left", end: "right" },
  vertical: { start: "up", end: "down" }
} as const;

export const otherAxis = (axis: Axis): Axis =>
  axis === "horizontal" ? "vertical" : "horizontal";

export const isLeaf = (node: TreeNode): node is Leaf => "id" in node;

/** The windows under a node, from left to right and top to bottom. */
export const leavesOf = (node: TreeNode): Leaf[] =>
  isLeaf(node) ? [node] : node.children.flatMap(leavesOf);

/** The windows under a node, starting with the one that had focus last. */
export const byFocus = (node: TreeNode): Leaf[] =>
  isLeaf(node) ? [node] : node.focusOrder.flatMap(byFocus);

const remove = <T>(list: T[], item: T) => {
  const index = list.indexOf(item);
  if (index >= 0) list.splice(index, 1);
};

function shiftTo<T>(list: T[], item: T, index: number) {
  remove(list, item);
  list.splice(index, 0, item);
}

function ancestorsOf(node: TreeNode) {
  const ancestors: Split[] = [];
  for (let split = node.parent; split; split = split.parent) {
    ancestors.push(split);
  }
  return ancestors;
}

const siblingsOf = (node: TreeNode) =>
  node.parent?.children.filter((child) => child !== node) ?? [];

/** The ancestor of a node, or the node itself, that is a child of `split`. */
const childTowards = (split: Split, node: TreeNode) =>
  [node, ...ancestorsOf(node)].find(({ parent }) => parent === split);

/** Resizes a node, with its siblings making up for it in proportion to their size. */
function resizeNode(node: TreeNode, target: number) {
  const siblings = siblingsOf(node);
  if (siblings.length === 0) {
    node.size = 1;
    return;
  }

  const size = Math.min(
    Math.max(target, MIN_SIZE),
    1 - siblings.length * MIN_SIZE
  );
  const delta = size - node.size;
  node.size = size;
  spread(siblings, -delta);
}

function spread(nodes: TreeNode[], delta: number) {
  const available = nodes.reduce((sum, { size }) => sum + size - MIN_SIZE, 0);
  if (available <= 0) return;
  for (const node of nodes) {
    node.size += ((node.size - MIN_SIZE) / available) * delta;
  }
}

/** Puts a split's children in its place. */
function flatten(split: Split) {
  const { parent } = split;
  if (!parent) return;

  for (const child of split.children) {
    child.parent = parent;
    child.size *= split.size;
  }
  parent.children.splice(parent.children.indexOf(split), 1, ...split.children);
  parent.focusOrder.splice(
    parent.focusOrder.indexOf(split),
    1,
    ...split.focusOrder
  );
  split.parent = null;
  split.children = [];
  split.focusOrder = [];
}

/** Takes out the splits under `parent` that make no difference. */
function flattenRedundant(parent: Split) {
  const [only] = parent.children;
  if (only && parent.children.length === 1) {
    if (isLeaf(only)) return;
    flatten(only);
    parent.axis = otherAxis(parent.axis);
    return;
  }

  for (const child of [...parent.children]) {
    if (isLeaf(child) || child.axis !== parent.axis) continue;
    const [grandchild] = child.children;
    if (grandchild && child.children.length === 1 && !isLeaf(grandchild)) {
      flatten(grandchild);
    }
    flatten(child);
  }
}

function detach(node: TreeNode) {
  if (node.parent?.parent && node.parent.children.length === 1) {
    flatten(node.parent);
  }
  const { parent } = node;
  if (!parent) return;

  remove(parent.children, node);
  remove(parent.focusOrder, node);
  node.parent = null;
  spread(parent.children, node.size);
}

function attach(node: TreeNode, parent: Split, index: number) {
  parent.children.splice(index, 0, node);
  parent.focusOrder.push(node);
  node.parent = parent;
  node.size = 0;
  resizeNode(node, 1 / parent.children.length);
}

/** Marks a node as the last to have focus, up to and including its ancestor `end`. */
function focusNode(node: TreeNode, end: TreeNode | null) {
  for (const child of [node, ...ancestorsOf(node)]) {
    if (child.parent) shiftTo(child.parent.focusOrder, child, 0);
    if (child === end) return;
  }
}

/** Moves a node to another split, or within its own. */
function relocate(node: TreeNode, target: Split, index: number) {
  if (node.parent === target) {
    shiftTo(target.children, node, index);
    return;
  }

  const ancestors = ancestorsOf(node).slice(0, 3);
  const targets = [target, ...ancestorsOf(target)];
  const common = ancestorsOf(node).find((split) => targets.includes(split));
  const from = common && childTowards(common, node);
  if (!common || !from) return;
  const focusIndex = common.focusOrder.indexOf(from);

  if (common === target) {
    detach(node);
    attach(node, target, index);
    shiftTo(target.focusOrder, node, focusIndex);
    return;
  }

  const to = childTowards(common, target);
  if (!to) return;
  const hadFocus = byFocus(from)[0] === node;
  const isFirst = focusIndex < common.focusOrder.indexOf(to);

  detach(node);
  attach(node, target, index);
  if (isFirst) {
    focusNode(node, to);
    if (hadFocus) shiftTo(common.focusOrder, to, focusIndex);
  }
  for (const ancestor of ancestors.reverse()) flattenRedundant(ancestor);
}

/** The window of a split that another one coming in from `side` ends up next to. */
function windowAt(split: Split, axis: Axis, side: Side): Leaf | undefined {
  const child =
    split.axis !== axis
      ? split.focusOrder[0]
      : side === "start"
        ? split.children[0]
        : split.children.at(-1);
  return child && !isLeaf(child) ? windowAt(child, axis, side) : child;
}

/** A tiling workspace, changed by the same commands GlazeWM takes. */
export class Tree {
  /** The commands that have been run on it, in order. */
  readonly commands: Command[] = [];
  readonly root: Split;
  /** Whether its focused window has focus out of all of them, and should keep it. */
  readonly hasFocus: boolean;

  constructor(root: Split, hasFocus = false) {
    this.root = root;
    this.hasFocus = hasFocus;
  }

  /**
   * The tiling windows of a workspace. The others don't take part in its layout. Without
   * `mayFocus`, it leaves focus wherever it goes.
   */
  static from(workspace: Workspace, mayFocus = true) {
    const read = (
      source: Workspace | (typeof workspace.children)[number],
      parent: Split | null
    ): TreeNode | null => {
      if (source.type === ContainerType.WINDOW) {
        return source.state.type === WindowType.TILING
          ? { id: source.id, size: source.tilingSize ?? 1, parent }
          : null;
      }

      const split: Split = {
        axis:
          source.tilingDirection === TilingDirection.VERTICAL
            ? "vertical"
            : "horizontal",
        size: "tilingSize" in source ? source.tilingSize : 1,
        parent,
        children: [],
        focusOrder: []
      };
      const byId = new Map(
        source.children.map((child) => [child.id, read(child, split)])
      );
      split.children = [...byId.values()].filter((child) => child !== null);
      split.focusOrder = source.childFocusOrder
        .map((id) => byId.get(id) ?? null)
        .filter((child) => child !== null);
      // GlazeWM can leave an empty split behind when a window closes.
      return split.children.length > 0 || !parent ? split : null;
    };
    const isFocused = (
      container: Workspace | (typeof workspace.children)[number]
    ): boolean =>
      container.type === ContainerType.WINDOW
        ? container.hasFocus && container.state.type === WindowType.TILING
        : container.children.some(isFocused);
    return new Tree(
      read(workspace, null) as Split,
      mayFocus && isFocused(workspace)
    );
  }

  /** A copy that commands can be tried on, with none run on it yet. */
  clone() {
    const copy = (node: TreeNode, parent: Split | null): TreeNode => {
      if (isLeaf(node)) return { ...node, parent };
      const split: Split = { ...node, parent, children: [], focusOrder: [] };
      split.children = node.children.map((child) => copy(child, split));
      split.focusOrder = node.focusOrder.map(
        (child) => split.children[node.children.indexOf(child)] as TreeNode
      );
      return split;
    };
    return new Tree(copy(this.root, null) as Split, this.hasFocus);
  }

  find(id: string) {
    return leavesOf(this.root).find((leaf) => leaf.id === id);
  }

  /** The window GlazeWM opens the next one beside. */
  get focused() {
    return byFocus(this.root)[0];
  }

  /**
   * Moves a window one step. It returns `false` and does nothing at the edge of the
   * workspace, where GlazeWM would send the window to another monitor.
   */
  move(id: string, axis: Axis, side: Side) {
    const node = this.find(id);
    if (!node?.parent) return false;

    // A window alone in a split moves as if the split weren't there.
    const alone = node.parent.parent !== null && siblingsOf(node).length === 0;
    const holder = alone ? node.parent : node;
    const { parent } = holder;
    if (!parent) return false;

    const along = parent.axis === axis;
    const step = side === "start" ? -1 : 1;
    const sibling = along
      ? parent.children[parent.children.indexOf(holder) + step]
      : undefined;
    const atEdge = !sibling && (along || parent.children.length === 1);
    if (atEdge && !parent.parent) return false;
    if (alone) flatten(node.parent);

    if (sibling && isLeaf(sibling)) {
      relocate(node, parent, parent.children.indexOf(sibling));
    } else if (sibling) {
      const beside = windowAt(
        sibling,
        axis,
        side === "start" ? "end" : "start"
      );
      if (!beside?.parent) return false;
      const target = beside.parent;
      const before = side === "end" && target.axis === axis;
      const index = target.children.indexOf(beside) + (before ? 0 : 1);
      relocate(node, target, index);
    } else {
      const ancestor = ancestorsOf(parent).find((split) => split.axis === axis);
      const child = ancestor && childTowards(ancestor, node);
      if (ancestor && child) {
        const index = ancestor.children.indexOf(child);
        relocate(node, ancestor, side === "start" ? index : index + 1);
      } else {
        this.turnAround(node, side);
      }
    }

    this.commands.push({
      id,
      text: `move --direction ${DIRECTIONS[axis][side]}`
    });
    return true;
  }

  /** Puts a window on one side of the workspace, and everything else on the other. */
  private turnAround(node: Leaf, side: Side) {
    const { root } = this;
    const others = root.children.filter((child) => child !== node);
    if (others.length > 1) {
      const split: Split = {
        axis: root.axis,
        size: others.reduce((sum, { size }) => sum + size, 0),
        parent: root,
        children: others,
        focusOrder: root.focusOrder.filter((child) => child !== node)
      };
      const index = Math.min(...others.map((o) => root.children.indexOf(o)));
      const focusIndex = Math.min(
        ...others.map((o) => root.focusOrder.indexOf(o))
      );
      for (const child of others) {
        child.parent = split;
        child.size /= split.size;
      }
      const isOther = (child: TreeNode) => others.includes(child);
      root.children.splice(index, 0, split);
      root.focusOrder.splice(focusIndex, 0, split);
      root.children = root.children.filter((child) => !isOther(child));
      root.focusOrder = root.focusOrder.filter((child) => !isOther(child));
    }

    root.axis = otherAxis(root.axis);
    relocate(node, root, side === "start" ? 0 : root.children.length);
    flattenRedundant(root);
    resizeNode(node, 0.5);
  }

  /** Sets the direction in which the next window opens beside this one. */
  aim(id: string, axis: Axis) {
    const node = this.find(id);
    const parent = node?.parent;
    if (!parent || parent.axis === axis) return;

    if (parent.children.length > 1) {
      const split: Split = {
        axis,
        size: node.size,
        parent,
        children: [node],
        focusOrder: [node]
      };
      parent.children.splice(parent.children.indexOf(node), 1, split);
      parent.focusOrder.splice(parent.focusOrder.indexOf(node), 1, split);
      node.parent = split;
      node.size = 1;
    } else if (parent.parent) {
      flatten(parent);
    } else {
      parent.axis = axis;
    }
    this.commands.push({ id, text: `set-tiling-direction ${axis}` });
  }

  /**
   * Gives focus back to a window. Moving another one can take it, as a window that's
   * moved out of a split counts as focused if the split had focus.
   */
  refocus(id: string) {
    const node = this.find(id);
    // In a workspace without focus, this would take it from the one that has it.
    if (!node || !this.hasFocus || this.focused === node) return;
    focusNode(node, null);
    this.commands.push({ id, text: `focus --container-id ${id}` });
  }

  /** What changes size when a window is resized along an axis. */
  private resizedWith(leaf: Leaf, axis: Axis) {
    const { parent } = leaf;
    if (!parent) return null;
    if (parent.axis !== axis) return parent.parent && parent;
    if (parent.children.length > 1) return leaf;
    return parent.parent?.parent ? parent.parent : null;
  }

  /** The window in a node that a command can resize it through. */
  private handleOf(node: TreeNode) {
    const axis = node.parent?.axis;
    return (
      axis && leavesOf(node).find((l) => this.resizedWith(l, axis) === node)
    );
  }

  canResize(node: TreeNode) {
    return this.handleOf(node) !== undefined;
  }

  /** Resizes a node to a share of its parent, through one of the windows in it. */
  resize(node: TreeNode, share: number) {
    const axis = node.parent?.axis;
    const leaf = this.handleOf(node);
    if (!axis || !leaf) return;

    // GlazeWM only reads whole numbers.
    const percent = Math.round(share * 100);
    resizeNode(node, percent / 100);
    const side = axis === "horizontal" ? "width" : "height";
    this.commands.push({ id: leaf.id, text: `size --${side} ${percent}%` });
  }

  /** Adds a window where GlazeWM opens the next one. */
  open(id: string) {
    const { root, focused } = this;
    const node: Leaf = { id, size: 0, parent: null };
    const parent = focused?.parent ?? root;
    const index = focused ? parent.children.indexOf(focused) + 1 : 0;
    attach(node, parent, index);
    focusNode(node, null);
  }

  close(id: string) {
    const node = this.find(id);
    if (!node) return;
    const ancestors = ancestorsOf(node).slice(0, 3);
    detach(node);
    for (const ancestor of ancestors.reverse()) flattenRedundant(ancestor);
  }
}
