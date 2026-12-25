import type { DatasetBundle, Group } from "../schema";
import { conceptToGroup, dissolveGroup } from "./mutations";
import { groupTree } from "./spatial";

type Branch = Pick<Group, "id" | "arranged" | "size"> & { subgroups?: Branch[] };
type Board = {
  layout: DatasetBundle["layout"];
  groups: Branch[];
  colors: Map<string, string>;
  membership: Map<string, { groupId: string; subgroupId?: string }>;
};

export type Moves = { undo: Board[]; redo: Board[] };
export type Direction = keyof Moves;
export const noMoves: Moves = { undo: [], redo: [] };

function collectBranchIds(branches: Branch[], out = new Set<string>()): Set<string> {
  for (const b of branches) {
    out.add(b.id);
    if (b.subgroups) collectBranchIds(b.subgroups, out);
  }
  return out;
}

// Keep only spatial data. Text, notes, relationships and other edits always
// come from the current bundle, including edits made while changing groups.
function snapshot(bundle: DatasetBundle): Board {
  function tree(groups: Group[]): Branch[] {
    return groups.map(({ id, arranged, size, subgroups }) => ({ id, arranged, size, subgroups: subgroups && tree(subgroups) }));
  }
  const colors = new Map<string, string>();
  for (const g of bundle.subject.groups) {
    if (g.color) colors.set(g.id, g.color);
  }
  return {
    layout: bundle.layout,
    groups: tree(bundle.subject.groups),
    colors,
    membership: new Map(bundle.concepts.concepts.map(({ id, groupId, subgroupId }) =>
      [id, { groupId, subgroupId }])),
  };
}

export function recordMove(moves: Moves, before: DatasetBundle): Moves {
  return { undo: [...moves.undo.slice(-99), snapshot(before)], redo: [] };
}

export function restoreMove(moves: Moves, direction: Direction, current: DatasetBundle) {
  const board = moves[direction].at(-1);
  if (!board) return;

  let working = current;
  const targetGroupIds = collectBranchIds(board.groups);
  for (const id of targetGroupIds) {
    if (working.concepts.concepts.some(c => c.id === id)) {
      working = conceptToGroup(working, id);
    }
  }
  for (const id of board.membership.keys()) {
    if (groupTree(working.subject.groups).has(id)) {
      working = dissolveGroup(working, id, true);
    }
  }

  const byId = groupTree(working.subject.groups);
  const savedColors = board.colors;
  function restore(branches: Branch[], depth = 0): Group[] {
    return branches.map(({ id, arranged, size, subgroups }) => {
      const { arranged: _arranged, size: _size, ...group } = byId.get(id)!.group;
      const color = depth === 0 ? (savedColors.get(id) ?? group.color) : undefined;
      return {
        ...group,
        ...(color ? { color } : {}),
        ...(arranged && { arranged }),
        ...(size && { size }),
        subgroups: subgroups && restore(subgroups, depth + 1),
      };
    });
  }
  const bundle: DatasetBundle = {
    ...working,
    layout: board.layout,
    subject: { ...working.subject, groups: restore(board.groups) },
    concepts: {
      ...working.concepts,
      concepts: working.concepts.concepts.map(c => ({ ...c, ...board.membership.get(c.id) })),
    },
  };
  const opposite = direction === "undo" ? "redo" : "undo";
  return {
    bundle,
    moves: {
      ...moves,
      [direction]: moves[direction].slice(0, -1),
      [opposite]: [...moves[opposite], snapshot(current)],
    },
  };
}
