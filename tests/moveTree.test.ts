import { describe, expect, it } from 'vitest';
import {
  createMoveTree,
  cycleVariation,
  deleteVariation,
  findNode,
  getCurrentNode,
  getPly,
  getUciHistoryToNode,
  goBack,
  goForward,
  goToEnd,
  goToNode,
  goToStart,
  isMainLineNode,
  playMove,
  promoteVariation,
  setNodeClassification
} from '../shared/moveTree';

describe('moveTree: play, branch, promote, delete, and 3-deep navigation', () => {
  it('plays moves, avoids duplicate sibling branches, and returns accurate sound cues', () => {
    let tree = createMoveTree();

    const r1 = playMove(tree, 'e2e4');
    expect(r1).not.toBeNull();
    expect(r1!.sound).toBe('move');
    expect(r1!.movedNode.san).toBe('e4');
    tree = r1!.state;

    const r2 = playMove(tree, 'e7e5');
    tree = r2!.state;
    const r3 = playMove(tree, 'g1f3');
    tree = r3!.state;
    const r4 = playMove(tree, 'b8c6');
    tree = r4!.state;
    const r5 = playMove(tree, 'f1b5');
    tree = r5!.state;
    const r6 = playMove(tree, 'a7a6');
    tree = r6!.state;
    const r7 = playMove(tree, 'b5c6'); // capture!
    expect(r7!.sound).toBe('capture');
    tree = r7!.state;

    // Step back to root and play e2e4 again -> navigates to existing main child, no duplicate!
    tree = goToStart(tree);
    const replay = playMove(tree, 'e2e4');
    expect(replay!.createdNewNode).toBe(false);
    expect(replay!.state.root.children).toHaveLength(1);
    expect(replay!.movedNode.id).toBe(r1!.movedNode.id);
  });

  it('builds a 3-deep variation, navigates it, promotes it, and deletes variations cleanly', () => {
    let tree = createMoveTree();

    // Main line: 1. e4 e5 2. Nf3 Nc6
    tree = playMove(tree, 'e2e4')!.state;
    const e5 = playMove(tree, 'e7e5')!.movedNode;
    tree = goToNode(playMove(tree, 'e7e5')!.state, e5.id);
    const nf3 = playMove(tree, 'g1f3')!.movedNode;
    tree = playMove(tree, 'g1f3')!.state;
    tree = playMove(tree, 'b8c6')!.state;

    // Level-1 variation after 1...e5: 2. Bc4 Nc6 3. d3
    tree = goToNode(tree, e5.id);
    const bc4Res = playMove(tree, 'f1c4')!;
    tree = bc4Res.state;
    expect(bc4Res.createdNewNode).toBe(true);
    expect(isMainLineNode(tree.root, bc4Res.movedNode.id)).toBe(false);

    const v1Nc6 = playMove(tree, 'b8c6')!;
    tree = v1Nc6.state;
    tree = playMove(tree, 'd2d3')!.state;

    // Level-2 variation after 2. Bc4 Nc6: 3. Qh5
    tree = goToNode(tree, v1Nc6.movedNode.id);
    const qh5 = playMove(tree, 'd1h5')!;
    tree = qh5.state;
    const v2G6 = playMove(tree, 'g7g6')!;
    tree = v2G6.state;

    // Level-3 variation after 3. Qh5 g6: 4. Qf3 (vs main of level-2 4. Qd1)
    const qd1 = playMove(tree, 'h5d1')!;
    tree = qd1.state;
    tree = goToNode(tree, v2G6.movedNode.id);
    const qf3 = playMove(tree, 'h5f3')!;
    tree = qf3.state;
    const v3Nf6 = playMove(tree, 'g8f6')!;
    tree = v3Nf6.state;

    expect(getPly(tree.root, v3Nf6.movedNode.id)).toBe(8);
    expect(getUciHistoryToNode(tree.root, v3Nf6.movedNode.id)).toEqual([
      'e2e4',
      'e7e5',
      'f1c4',
      'b8c6',
      'd1h5',
      'g7g6',
      'h5f3',
      'g8f6'
    ]);

    // Navigation: back -> forward -> cycleVariation
    tree = goBack(tree); // at Qf3
    expect(getCurrentNode(tree).id).toBe(qf3.movedNode.id);
    tree = cycleVariation(tree, -1); // switch to sibling Qd1
    expect(getCurrentNode(tree).id).toBe(qd1.movedNode.id);
    tree = cycleVariation(tree, 1); // switch back to Qf3
    expect(getCurrentNode(tree).id).toBe(qf3.movedNode.id);
    tree = goForward(tree);
    expect(getCurrentNode(tree).id).toBe(v3Nf6.movedNode.id);

    // Promote level-3 variation one step -> Qf3 becomes children[0] of g6
    tree = promoteVariation(tree, v3Nf6.movedNode.id, false);
    const g6Node = findNode(tree.root, v2G6.movedNode.id)!;
    expect(g6Node.children[0]?.id).toBe(qf3.movedNode.id);

    // Promote all the way to main line
    tree = promoteVariation(tree, v3Nf6.movedNode.id, true);
    expect(isMainLineNode(tree.root, v3Nf6.movedNode.id)).toBe(true);
    expect(goToEnd(goToStart(tree)).currentId).toBe(v3Nf6.movedNode.id);

    // Delete old main line branch (now variation 2. Nf3)
    tree = deleteVariation(tree, nf3.id);
    expect(findNode(tree.root, nf3.id)).toBeNull();
    // Current node wasn't inside nf3 subtree so it stays at v3Nf6
    expect(tree.currentId).toBe(v3Nf6.movedNode.id);

    // Deleting a node while cursor is inside it moves cursor to parent
    tree = deleteVariation(tree, qf3.movedNode.id);
    expect(findNode(tree.root, qf3.movedNode.id)).toBeNull();
    expect(tree.currentId).toBe(v2G6.movedNode.id);

    // Cannot delete root
    const unchanged = deleteVariation(tree, 'root');
    expect(unchanged.root.id).toBe('root');
  });

  it('detects castle, promotion, check, end sounds and updates node classification', () => {
    // Promotion + checkmate
    const promoTree = createMoveTree('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    const promoRes = playMove(promoTree, { from: 'a7', to: 'a8', promotion: 'q' })!;
    expect(promoRes.sound).toBe('check'); // a8=Q+ is check

    // Castling
    const castleTree = createMoveTree('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    const castleRes = playMove(castleTree, 'e1g1')!;
    expect(castleRes.sound).toBe('castle');

    // Classification badge assignment
    const updated = setNodeClassification(castleRes.state, castleRes.movedNode.id, 'best');
    expect(getCurrentNode(updated).classification).toBe('best');
  });
});
