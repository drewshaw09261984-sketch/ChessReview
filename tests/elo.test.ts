import { describe, expect, it } from 'vitest';
import { estimateElo } from '../shared/elo';

describe('elo estimate', () => {
  it('hides estimate under 10 moves and interpolates anchors above 10 moves', () => {
    expect(estimateElo(85, 0)).toBeNull();
    expect(estimateElo(85, 9)).toBeNull();
    expect(estimateElo(0, 10)).toBe(400);
    expect(estimateElo(50, 10)).toBe(800);
    expect(estimateElo(70, 20)).toBe(1350);
    expect(estimateElo(80, 20)).toBe(1700);
    expect(estimateElo(90, 20)).toBe(2150);
    expect(estimateElo(97, 20)).toBe(2600);
    expect(estimateElo(100, 20)).toBe(2900);
    expect(estimateElo(75, 25)).toBe(1525);
  });
});
