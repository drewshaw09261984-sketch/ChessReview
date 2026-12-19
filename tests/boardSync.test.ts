import { describe, expect, it } from 'vitest';
import {
  BEST_ARROW_COLOR,
  PLAYED_ARROW_COLOR,
  computeBoardArrows,
  computeDestinationBadge,
  computeEvalBarState,
  computeLastMoveSquares,
  cycleAlternativeLine
} from '../shared/boardSync';
import { MOVE_CLASS_META, type AnalysisSnapshot, type MoveClass, type MoveNode } from '../shared/types';
import { soundEngine } from '../src/audio/soundEngine';

function makeNode(overrides: Partial<MoveNode> = {}): MoveNode {
  return {
    id: 'm1',
    parentId: 'root',
    uci: 'e2e4',
    san: 'e4',
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    children: [],
    ...overrides
  };
}

function makeSnapshot(overrides: Partial<AnalysisSnapshot> = {}): AnalysisSnapshot {
  return {
    requestId: 10,
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    moves: ['e2e4'],
    sideToMove: 'b',
    lines: [
      { multipv: 1, depth: 12, nodes: 1000, score: { cp: 210 }, pv: ['c7c5'] },
      { multipv: 2, depth: 12, nodes: 1000, score: { cp: 180 }, pv: ['e7e5'] },
      { multipv: 3, depth: 12, nodes: 1000, score: { cp: 150 }, pv: ['e7e6'] },
      { multipv: 4, depth: 12, nodes: 1000, score: { cp: 120 }, pv: ['c7c6'] },
      { multipv: 5, depth: 12, nodes: 1000, score: { cp: 90 }, pv: ['d7d5'] }
    ],
    bestMove: null,
    terminal: null,
    status: 'searching',
    error: null,
    updatedAt: 1000,
    ...overrides
  };
}

describe('boardSync: arrows, eval bar, destination badge, and audio safety', () => {
  it('draws best and played arrows by default and cycles alternative lines individually', () => {
    const playedChild = makeNode({ id: 'm2', parentId: 'm1', uci: 'g8f6', san: 'Nf6' });
    const current = makeNode({ children: [playedChild] });
    const analysis = makeSnapshot();

    const arrows = computeBoardArrows({
      currentNode: current,
      analysis,
      expectedRequestId: 10,
      expectedMoves: ['e2e4'],
      showArrows: true
    });

    expect(arrows.find((a) => a.role === 'best')).toEqual({
      startSquare: 'c7',
      endSquare: 'c5',
      color: BEST_ARROW_COLOR,
      role: 'best'
    });
    expect(arrows.find((a) => a.role === 'played')).toEqual({
      startSquare: 'g8',
      endSquare: 'f6',
      color: PLAYED_ARROW_COLOR,
      role: 'played'
    });
    expect(arrows.filter((a) => a.role.startsWith('alt'))).toHaveLength(0);
    expect(arrows.at(-1)?.role).toBe('best');

    const selected = computeBoardArrows({
      currentNode: current,
      analysis,
      expectedRequestId: 10,
      expectedMoves: ['e2e4'],
      showArrows: true,
      selectedLine: 3
    });
    expect(selected.find((a) => a.role === 'alt3')).toEqual({
      startSquare: 'e7',
      endSquare: 'e6',
      color: expect.any(String),
      role: 'alt3'
    });
    expect([null, cycleAlternativeLine(null), cycleAlternativeLine(2), cycleAlternativeLine(3),
      cycleAlternativeLine(4), cycleAlternativeLine(5)]).toEqual([null, 2, 3, 4, 5, null]);
  });

  it('drops stale engine arrows and eval bar when requestId or move history mismatches', () => {
    const playedChild = makeNode({ id: 'm2', parentId: 'm1', uci: 'e7e5', san: 'e5' });
    const current = makeNode({ children: [playedChild] });
    const staleAnalysis = makeSnapshot({ requestId: 9 });

    const arrows = computeBoardArrows({
      currentNode: current,
      analysis: staleAnalysis,
      expectedRequestId: 10,
      expectedMoves: ['e2e4'],
      showArrows: true
    });
    // Played continuation arrow still reflects current tree node, while stale engine lines are omitted
    expect(arrows).toEqual([
      { startSquare: 'e7', endSquare: 'e5', color: PLAYED_ARROW_COLOR, role: 'played' }
    ]);

    const evalState = computeEvalBarState({
      analysis: staleAnalysis,
      expectedRequestId: 10,
      expectedMoves: ['e2e4']
    });
    expect(evalState).toEqual({ whitePercent: 50, label: '0.0', hasEval: false });
  });

  it('formats eval bar +2.1 and M4 labels with win probability', () => {
    const cpEval = computeEvalBarState({
      analysis: makeSnapshot(),
      expectedRequestId: 10,
      expectedMoves: ['e2e4']
    });
    expect(cpEval.label).toBe('+2.1');
    expect(cpEval.whitePercent).toBeGreaterThan(68);
    expect(cpEval.hasEval).toBe(true);

    const mateEval = computeEvalBarState({
      analysis: makeSnapshot({
        lines: [{ multipv: 1, depth: 10, nodes: 500, score: { mate: 4 }, pv: ['d1h5'] }]
      }),
      expectedRequestId: 10,
      expectedMoves: ['e2e4']
    });
    expect(mateEval).toEqual({ whitePercent: 100, label: 'M4', hasEval: true });
  });

  it('computes destination badge and last move squares across all 11 MoveClass labels', () => {
    const classes = Object.keys(MOVE_CLASS_META) as MoveClass[];
    expect(classes).toHaveLength(11);

    for (const cls of classes) {
      const node = makeNode({ uci: 'e2e4', classification: cls });
      expect(computeDestinationBadge(node)).toEqual({ square: 'e4', classification: cls });
    }
    expect(computeLastMoveSquares(makeNode({ uci: 'g1f3' }))).toEqual({ from: 'g1', to: 'f3' });
  });

  it('handles sound mute toggling safely in headless Node environment', () => {
    soundEngine.setMuted(true);
    expect(soundEngine.isMuted()).toBe(true);
    expect(() => soundEngine.play('move')).not.toThrow();

    soundEngine.setMuted(false);
    expect(soundEngine.isMuted()).toBe(false);
    expect(() => soundEngine.play('end')).not.toThrow();
  });
});
