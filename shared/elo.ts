const ELO_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [0, 400],
  [50, 800],
  [70, 1350],
  [80, 1700],
  [90, 2150],
  [97, 2600],
  [100, 2900]
];

/**
 * Interpolates accuracy -> Elo estimate. Returns null when player has fewer than 10 moves.
 */
export function estimateElo(accuracy: number, moveCount: number): number | null {
  if (moveCount < 10) return null;

  const clampedAcc = Math.max(0, Math.min(100, accuracy));

  for (let i = 1; i < ELO_ANCHORS.length; i++) {
    const prev = ELO_ANCHORS[i - 1]!;
    const curr = ELO_ANCHORS[i]!;
    if (clampedAcc <= curr[0]) {
      const span = curr[0] - prev[0];
      const t = span > 0 ? (clampedAcc - prev[0]) / span : 0;
      return Math.round(prev[1] + t * (curr[1] - prev[1]));
    }
  }

  return 2900;
}
