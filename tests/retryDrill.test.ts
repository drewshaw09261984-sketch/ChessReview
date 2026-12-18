import { describe, expect, it } from 'vitest';
import {
  evaluateRetryMoveWithScores,
  extractRetryTargets,
  getRetryHintDetails
} from '../shared/retryDrill';
import type { SavedReviewRecord } from '../shared/types';

function makeMockReview(): SavedReviewRecord {
  const f0 = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const f1 = 'rnbqkbnr/pppppppp/8/8/5P2/8/PPPPP1PP/RNBQKBNR b KQkq - 0 1';
  const f2 = 'rnbqkbnr/pppp1ppp/8/4p3/5P2/8/PPPPP1PP/RNBQKBNR w KQkq - 0 2';
  const f3 = 'rnbqkbnr/pppp1ppp/8/4p3/5PP1/8/PPPPP2P/RNBQKBNR b KQkq - 0 2';

  return {
    id: 1,
    gameId: 1,
    game: {
      id: 1,
      source: 'pgn',
      sourceId: 'g1',
      pgn: '1. f4 e5 2. g4',
      white: 'W',
      black: 'B',
      result: '0-1',
      eco: 'A02',
      opening: "Bird's Opening",
      playedAt: '2026-12-07'
    },
    engine: 'Stockfish 19',
    nodes: 250_000,
    classifierVersion: 1,
    whiteAcc: 40,
    blackAcc: 95,
    summary: {
      eco: 'A02',
      opening: "Bird's Opening",
      white: {
        accuracy: 40,
        eloEstimate: null,
        moveCount: 2,
        phaseAccuracy: { opening: 40, middlegame: null, endgame: null },
        counts: {
          book: 0,
          brilliant: 0,
          great: 0,
          best: 0,
          excellent: 0,
          good: 1,
          tricky: 0,
          inaccuracy: 0,
          mistake: 0,
          miss: 0,
          blunder: 1
        }
      },
      black: {
        accuracy: 95,
        eloEstimate: null,
        moveCount: 1,
        phaseAccuracy: { opening: 95, middlegame: null, endgame: null },
        counts: {
          book: 1,
          brilliant: 0,
          great: 0,
          best: 0,
          excellent: 0,
          good: 0,
          tricky: 0,
          inaccuracy: 0,
          mistake: 0,
          miss: 0,
          blunder: 0
        }
      }
    },
    positions: [
      { ply: 0, fen: f0, moveUci: null, bestScore: { cp: 25 }, bestPv: ['e2e4'], secondScore: { cp: 20 }, classification: null, accuracy: null },
      { ply: 1, fen: f1, moveUci: 'f2f4', bestScore: { cp: -40 }, bestPv: ['e7e5'], secondScore: { cp: -20 }, classification: 'good', accuracy: 88 },
      { ply: 2, fen: f2, moveUci: 'e7e5', bestScore: { cp: -50 }, bestPv: ['f4e5'], secondScore: { cp: -60 }, classification: 'book', accuracy: 100 },
      { ply: 3, fen: f3, moveUci: 'g2g4', bestScore: { mate: -1 }, bestPv: ['d8h4'], secondScore: { cp: -400 }, classification: 'blunder', accuracy: 0 }
    ],
    createdAt: '2026-12-07'
  };
}

describe('retryDrill: target extraction, delta <= 2.5 acceptance, and hints', () => {
  it('extracts only inaccuracy/mistake/miss/blunder for the chosen player', () => {
    const review = makeMockReview();
    const whiteTargets = extractRetryTargets(review, 'w');
    expect(whiteTargets).toHaveLength(1);
    expect(whiteTargets[0]?.ply).toBe(3);
    expect(whiteTargets[0]?.actualMoveUci).toBe('g2g4');
    expect(whiteTargets[0]?.bestSan).toBe('fxe5');

    const blackTargets = extractRetryTargets(review, 'b');
    expect(blackTargets).toHaveLength(0);
  });

  it('accepts PV1 and any move with delta <= 2.5, and rejects moves with delta > 2.5', () => {
    const target = extractRetryTargets(makeMockReview(), 'w')[0]!;

    // PV1 (fxe5) -> accepted with delta 0
    const pv1Res = evaluateRetryMoveWithScores({
      target,
      attemptUci: 'f4e5',
      afterScore: { cp: -50 }
    });
    expect(pv1Res.accepted).toBe(true);
    expect(pv1Res.delta).toBe(0);

    // Alternative move with small drop (before cp=-50 -> 45.4%, after cp=-70 -> 43.6%, delta=1.8 <= 2.5)
    const altGood = evaluateRetryMoveWithScores({
      target,
      attemptUci: 'd2d3',
      afterScore: { cp: -70 }
    });
    expect(altGood.accepted).toBe(true);
    expect(altGood.delta).toBeLessThanOrEqual(2.5);

    // Bad move (delta > 2.5)
    const altBad = evaluateRetryMoveWithScores({
      target,
      attemptUci: 'g2g4',
      afterScore: { mate: -1 }
    });
    expect(altBad.accepted).toBe(false);
    expect(altBad.delta).toBeGreaterThan(2.5);
  });

  it('progresses hint from piece square to full arrow', () => {
    const target = extractRetryTargets(makeMockReview(), 'w')[0]!;
    expect(getRetryHintDetails(target, 0)).toEqual({
      pieceSquare: null,
      pieceLabel: null,
      arrow: null
    });
    expect(getRetryHintDetails(target, 1)).toEqual({
      pieceSquare: 'f4',
      pieceLabel: 'Pawn',
      arrow: null
    });
    expect(getRetryHintDetails(target, 2)).toEqual({
      pieceSquare: 'f4',
      pieceLabel: 'Pawn',
      arrow: { from: 'f4', to: 'e5' }
    });
  });
});
