import { describe, expect, it } from 'vitest';
import {
  computeGameAccuracy,
  computeMoveAccuracy,
  getGamePhase
} from '../shared/accuracy';

describe('accuracy and game phase math', () => {
  it('computes move accuracy from Win% delta and clamps 0..100', () => {
    expect(computeMoveAccuracy(0)).toBeCloseTo(100, 3);
    expect(computeMoveAccuracy(5)).toBeCloseTo(103.1668 * Math.exp(-0.04354 * 5) - 3.1669, 4);
    expect(computeMoveAccuracy(100)).toBeGreaterThanOrEqual(0);
    expect(computeMoveAccuracy(-5)).toBeCloseTo(100, 3);
  });

  it('computes Lichess game accuracy using volatility-weighted and harmonic means', () => {
    const winProbs = [52, 52, 53, 50, 48, 49, 75, 40, 41, 40];
    const perfect = computeGameAccuracy(winProbs, [
      { plyIndex: 1, accuracy: 100 },
      { plyIndex: 3, accuracy: 100 },
      { plyIndex: 5, accuracy: 100 },
      { plyIndex: 7, accuracy: 100 }
    ]);
    expect(perfect).toBeCloseTo(100, 3);

    const mixed = computeGameAccuracy(winProbs, [
      { plyIndex: 1, accuracy: 98 },
      { plyIndex: 3, accuracy: 85 },
      { plyIndex: 5, accuracy: 40 },
      { plyIndex: 7, accuracy: 92 }
    ]);
    expect(mixed).toBeGreaterThan(50);
    expect(mixed).toBeLessThan(90);
  });

  it('classifies game phase accurately', () => {
    // Starting position at ply 1 -> opening
    expect(
      getGamePhase('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 1)
    ).toBe('opening');
    // Same material at ply 21 -> middlegame
    expect(
      getGamePhase('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 11', 21)
    ).toBe('middlegame');
    // <= 6 non-king/non-pawn pieces even at ply 12 -> endgame
    expect(getGamePhase('4k3/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQ - 0 7', 12)).toBe('endgame');
  });
});
