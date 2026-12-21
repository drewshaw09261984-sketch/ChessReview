import { describe, expect, it } from 'vitest';
import { estimateElo, extractPgnEloRatings } from '../shared/elo';

describe('Elo estimate', () => {
  it('uses the conservative accuracy curve and keeps the 10-move minimum', () => {
    expect(estimateElo(85, 0)).toBeNull();
    expect(estimateElo(85, 9)).toBeNull();
    expect(estimateElo(0, 10)).toBe(100);
    expect(estimateElo(70, 10)).toBe(600);
    expect(estimateElo(75, 20)).toBe(1100);
    expect(estimateElo(82.8, 20)).toBe(1880);
    expect(estimateElo(100, 20)).toBe(3000);
  });

  it('anchors estimates to both actual ratings and caps non-extreme single-game swings', () => {
    expect(
      estimateElo(82.8, 20, { playerElo: 1800, opponentElo: 1600 })
    ).toBe(1800);
    expect(
      estimateElo(75, 20, { playerElo: 1800, opponentElo: 1600 })
    ).toBe(1605);
    expect(
      estimateElo(70, 20, { playerElo: 1800, opponentElo: 1600 })
    ).toBe(1480);
    expect(
      estimateElo(70, 20, { playerElo: 2000, opponentElo: 100 })
    ).toBe(1600);
    expect(
      estimateElo(82.8, 20, { playerElo: 1800, opponentElo: null })
    ).toBe(1880);
  });

  it('dampens high unrated estimates for short and heavily one-sided games', () => {
    expect(estimateElo(82.8, 10, { totalGameMoves: 10 })).toBe(1823);
    expect(estimateElo(82.8, 10, { totalGameMoves: 30, opponentAccuracy: 50 })).toBe(1823);
    expect(
      estimateElo(82.8, 10, { totalGameMoves: 10, opponentAccuracy: 50 })
    ).toBe(1775);
  });

  it('extracts valid WhiteElo and BlackElo PGN headers and ignores unrated values', () => {
    expect(
      extractPgnEloRatings(
        '[Event "Rated game"]\n[WhiteElo "1842"]\n[BlackElo "1760"]\n\n1. e4 e5'
      )
    ).toEqual({ white: 1842, black: 1760 });
    expect(
      extractPgnEloRatings('[WhiteElo "0"]\n[BlackElo "?"]\n\n1. e4 e5')
    ).toEqual({ white: null, black: null });
  });
});
