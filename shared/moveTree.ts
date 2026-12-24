import { Chess } from 'chess.js';
import type { MoveClass, MoveNode, StoredPositionRow } from './types';

export const DEFAULT_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export type SoundEventKind = 'move' | 'capture' | 'check' | 'castle' | 'promote' | 'end';

export interface MoveTreeState {
  root: MoveNode;
  currentId: string;
  nextNodeSeq: number;
}

export interface PlayMoveResult {
  state: MoveTreeState;
  movedNode: MoveNode;
  createdNewNode: boolean;
  sound: SoundEventKind;
}

export function createMoveTree(startFen: string = DEFAULT_START_FEN): MoveTreeState {
  // Validate starting FEN via chess.js
  const chess = new Chess(startFen);
  return {
    root: {
      id: 'root',
      parentId: null,
      uci: '',
      san: '',
      fen: chess.fen(),
      children: []
    },
    currentId: 'root',
    nextNodeSeq: 1
  };
}

export function findNode(root: MoveNode, id: string): MoveNode | null {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

export function getPathToNode(root: MoveNode, id: string): MoveNode[] {
  if (root.id === id) return [root];
  for (const child of root.children) {
    const sub = getPathToNode(child, id);
    if (sub.length > 0) {
      return [root, ...sub];
    }
  }
  return [];
}

export function getUciHistoryToNode(root: MoveNode, id: string): string[] {
  const path = getPathToNode(root, id);
  return path.slice(1).map((node) => node.uci);
}

export function getPly(root: MoveNode, id: string): number {
  const path = getPathToNode(root, id);
  return Math.max(0, path.length - 1);
}

export function getCurrentNode(state: MoveTreeState): MoveNode {
  return findNode(state.root, state.currentId) ?? state.root;
}

export function classifySoundForMove(
  fenBefore: string,
  moveInput: { from: string; to: string; promotion?: string } | string
): SoundEventKind {
  const chess = new Chess(fenBefore);
  const move = chess.move(moveInput);
  if (chess.isGameOver()) return 'end';
  if (chess.inCheck()) return 'check';
  if (move.promotion) return 'promote';
  if (move.isKingsideCastle() || move.isQueensideCastle()) return 'castle';
  if (move.isCapture()) return 'capture';
  return 'move';
}

function mapTreeNode(
  node: MoveNode,
  targetId: string,
  transform: (target: MoveNode) => MoveNode
): MoveNode {
  if (node.id === targetId) {
    return transform(node);
  }
  let changed = false;
  const nextChildren = node.children.map((child) => {
    const updated = mapTreeNode(child, targetId, transform);
    if (updated !== child) changed = true;
    return updated;
  });
  return changed ? { ...node, children: nextChildren } : node;
}

function parseUciOrObject(
  input: string | { from: string; to: string; promotion?: string }
): { from: string; to: string; promotion?: string } {
  if (typeof input !== 'string') return input;
  const trimmed = input.trim();
  return {
    from: trimmed.slice(0, 2),
    to: trimmed.slice(2, 4),
    promotion: trimmed.length === 5 ? trimmed[4] : undefined
  };
}

export function playMove(
  state: MoveTreeState,
  input: string | { from: string; to: string; promotion?: string },
  classification?: MoveClass
): PlayMoveResult | null {
  const current = getCurrentNode(state);
  const chess = new Chess(state.root.fen);
  const historyUci = getUciHistoryToNode(state.root, current.id);
  for (const uci of historyUci) {
    chess.move(parseUciOrObject(uci));
  }

  let played;
  try {
    played = chess.move(parseUciOrObject(input));
  } catch {
    return null;
  }

  const uci = `${played.from}${played.to}${played.promotion ?? ''}`;
  const sound: SoundEventKind = chess.isGameOver()
    ? 'end'
    : chess.inCheck()
      ? 'check'
      : played.promotion
        ? 'promote'
        : played.isKingsideCastle() || played.isQueensideCastle()
          ? 'castle'
          : played.isCapture()
            ? 'capture'
            : 'move';

  // If this exact move already exists among current children, navigate to it instead of duplicating.
  const existing = current.children.find((child) => child.uci === uci);
  if (existing) {
    const nextRoot =
      classification && existing.classification !== classification
        ? mapTreeNode(state.root, existing.id, (n) => ({ ...n, classification }))
        : state.root;
    const movedNode = findNode(nextRoot, existing.id) ?? existing;
    return {
      state: {
        ...state,
        root: nextRoot,
        currentId: existing.id
      },
      movedNode,
      createdNewNode: false,
      sound
    };
  }

  const newNode: MoveNode = {
    id: `m${state.nextNodeSeq}`,
    parentId: current.id,
    uci,
    san: played.san,
    fen: chess.fen(),
    ...(classification ? { classification } : {}),
    children: []
  };

  const nextRoot = mapTreeNode(state.root, current.id, (target) => ({
    ...target,
    children: [...target.children, newNode]
  }));

  return {
    state: {
      root: nextRoot,
      currentId: newNode.id,
      nextNodeSeq: state.nextNodeSeq + 1
    },
    movedNode: newNode,
    createdNewNode: true,
    sound
  };
}

export function goToNode(state: MoveTreeState, nodeId: string): MoveTreeState {
  if (state.currentId === nodeId) return state;
  if (!findNode(state.root, nodeId)) return state;
  return { ...state, currentId: nodeId };
}

export function goBack(state: MoveTreeState): MoveTreeState {
  const current = getCurrentNode(state);
  if (!current.parentId) return state;
  return { ...state, currentId: current.parentId };
}

export function goForward(state: MoveTreeState): MoveTreeState {
  const current = getCurrentNode(state);
  const firstChild = current.children[0];
  if (!firstChild) return state;
  return { ...state, currentId: firstChild.id };
}

export function goToStart(state: MoveTreeState): MoveTreeState {
  if (state.currentId === state.root.id) return state;
  return { ...state, currentId: state.root.id };
}

export function goToEnd(state: MoveTreeState): MoveTreeState {
  let cursor = getCurrentNode(state);
  while (cursor.children[0]) {
    cursor = cursor.children[0];
  }
  if (cursor.id === state.currentId) return state;
  return { ...state, currentId: cursor.id };
}

export function cycleVariation(state: MoveTreeState, direction: -1 | 1): MoveTreeState {
  const current = getCurrentNode(state);
  if (current.parentId) {
    const parent = findNode(state.root, current.parentId);
    if (parent && parent.children.length > 1) {
      const idx = parent.children.findIndex((c) => c.id === current.id);
      if (idx >= 0) {
        const nextIdx = idx + direction;
        if (nextIdx >= 0 && nextIdx < parent.children.length) {
          const sibling = parent.children[nextIdx];
          if (sibling) return { ...state, currentId: sibling.id };
        }
      }
    }
  }
  if (direction === 1 && current.children.length > 1) {
    const firstAlt = current.children[1];
    if (firstAlt) return { ...state, currentId: firstAlt.id };
  }
  return state;
}

/**
 * Promotes the nearest branching ancestor of `nodeId` one position toward the main line (children[0]).
 * If `toMainLine` is true, promotes every branching ancestor along the path to `children[0]`.
 */
export function promoteVariation(
  state: MoveTreeState,
  nodeId: string,
  toMainLine: boolean = false
): MoveTreeState {
  const path = getPathToNode(state.root, nodeId);
  if (path.length < 2) return state;

  let nextRoot = state.root;

  if (toMainLine) {
    for (let i = 1; i < path.length; i++) {
      const parent = path[i - 1];
      const child = path[i];
      if (!parent || !child) continue;
      nextRoot = mapTreeNode(nextRoot, parent.id, (p) => {
        const idx = p.children.findIndex((c) => c.id === child.id);
        if (idx <= 0) return p;
        const reordered = [...p.children];
        const [picked] = reordered.splice(idx, 1);
        if (!picked) return p;
        reordered.unshift(picked);
        return { ...p, children: reordered };
      });
    }
  } else {
    // Walk from leaf upward and swap the nearest branch up one slot toward children[0]
    for (let i = path.length - 1; i >= 1; i--) {
      const parent = path[i - 1];
      const child = path[i];
      if (!parent || !child) continue;
      const idx = parent.children.findIndex((c) => c.id === child.id);
      if (idx > 0) {
        nextRoot = mapTreeNode(nextRoot, parent.id, (p) => {
          const curIdx = p.children.findIndex((c) => c.id === child.id);
          if (curIdx <= 0) return p;
          const reordered = [...p.children];
          const prev = reordered[curIdx - 1];
          const cur = reordered[curIdx];
          if (!prev || !cur) return p;
          reordered[curIdx - 1] = cur;
          reordered[curIdx] = prev;
          return { ...p, children: reordered };
        });
        break;
      }
    }
  }

  return nextRoot === state.root ? state : { ...state, root: nextRoot };
}

export function deleteVariation(state: MoveTreeState, nodeId: string): MoveTreeState {
  if (nodeId === state.root.id) return state;
  const target = findNode(state.root, nodeId);
  if (!target || !target.parentId) return state;

  const isCurrentInsideDeleted = Boolean(findNode(target, state.currentId));
  const fallbackId = isCurrentInsideDeleted ? target.parentId : state.currentId;

  const nextRoot = mapTreeNode(state.root, target.parentId, (parent) => ({
    ...parent,
    children: parent.children.filter((c) => c.id !== nodeId)
  }));

  return {
    ...state,
    root: nextRoot,
    currentId: fallbackId
  };
}

export function setNodeClassification(
  state: MoveTreeState,
  nodeId: string,
  classification: MoveClass | undefined
): MoveTreeState {
  const existing = findNode(state.root, nodeId);
  if (!existing || existing.classification === classification) return state;
  const nextRoot = mapTreeNode(state.root, nodeId, (node) => {
    if (classification === undefined) {
      const copy = { ...node };
      delete copy.classification;
      return copy;
    }
    return { ...node, classification };
  });
  return { ...state, root: nextRoot };
}

export function isMainLineNode(root: MoveNode, nodeId: string): boolean {
  const path = getPathToNode(root, nodeId);
  for (let i = 1; i < path.length; i++) {
    const parent = path[i - 1];
    const child = path[i];
    if (!parent || !child || parent.children[0]?.id !== child.id) {
      return false;
    }
  }
  return path.length > 0;
}

export function buildMoveTreeFromPositions(positions: readonly StoredPositionRow[]): MoveTreeState {
  if (positions.length === 0) {
    return createMoveTree();
  }

  const sorted = [...positions].sort((a, b) => a.ply - b.ply);
  const startFen = sorted[0]?.fen ?? DEFAULT_START_FEN;
  const chess = new Chess(startFen);
  const root: MoveNode = {
    id: 'root',
    parentId: null,
    uci: '',
    san: '',
    fen: chess.fen(),
    children: []
  };

  let cursor = root;
  let seq = 1;

  for (let i = 1; i < sorted.length; i++) {
    const pos = sorted[i]!;
    if (!pos.moveUci) continue;
    let played;
    try {
      played = chess.move(parseUciOrObject(pos.moveUci));
    } catch {
      continue;
    }
    const uci = `${played.from}${played.to}${played.promotion ?? ''}`;
    const node: MoveNode = {
      id: `m${seq++}`,
      parentId: cursor.id,
      uci,
      san: played.san,
      fen: chess.fen(),
      ...(pos.classification ? { classification: pos.classification } : {}),
      children: []
    };
    cursor.children = [node];
    cursor = node;
  }

  return {
    root,
    currentId: root.id,
    nextNodeSeq: seq
  };
}

export function buildMoveTreeFromPgn(pgn: string): MoveTreeState {
  const loaded = new Chess();
  loaded.loadPgn(pgn);
  const headers = loaded.getHeaders();
  const startFen =
    typeof headers.FEN === 'string' && headers.FEN.trim().length > 0
      ? headers.FEN.trim()
      : DEFAULT_START_FEN;

  const chess = new Chess(startFen);
  const root: MoveNode = {
    id: 'root',
    parentId: null,
    uci: '',
    san: '',
    fen: chess.fen(),
    children: []
  };

  let cursor = root;
  let seq = 1;

  for (const move of loaded.history({ verbose: true })) {
    let played;
    try {
      played = chess.move({
        from: move.from,
        to: move.to,
        promotion: move.promotion
      });
    } catch {
      continue;
    }
    const uci = `${played.from}${played.to}${played.promotion ?? ''}`;
    const node: MoveNode = {
      id: `m${seq++}`,
      parentId: cursor.id,
      uci,
      san: played.san,
      fen: chess.fen(),
      children: []
    };
    cursor.children = [node];
    cursor = node;
  }

  return {
    root,
    currentId: root.id,
    nextNodeSeq: seq
  };
}

export function exportMainLineToPgn(
  root: MoveNode,
  headers?: { white?: string; black?: string; result?: string }
): string {
  const chess = new Chess(root.fen);
  if (headers?.white) chess.setHeader('White', headers.white);
  if (headers?.black) chess.setHeader('Black', headers.black);
  if (headers?.result) chess.setHeader('Result', headers.result);

  let cursor = root.children[0];
  while (cursor) {
    const uci = cursor.uci;
    chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length === 5 ? uci[4] : undefined
    });
    cursor = cursor.children[0];
  }
  return chess.pgn();
}
