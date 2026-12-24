import type { GamePhase, MoveClass, MoveClassCounts, SideSummary } from './types';
import { estimateElo, type EloRatings } from './elo';

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Move accuracy = clamp(103.1668 * e^(-0.04354 * delta) - 3.1669, 0, 100)
 */
export function computeMoveAccuracy(delta: number): number {
  const raw = 103.1668 * Math.exp(-0.04354 * Math.max(0, delta)) - 3.1669;
  return clamp(raw, 0, 100);
}

function stdev(values: readonly number[]): number {
  if (values.length < 2) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  const mean = sum / values.length;
  let sqSum = 0;
  for (const v of values) {
    const diff = v - mean;
    sqSum += diff * diff;
  }
  return Math.sqrt(sqSum / values.length);
}

/**
 * Lichess game accuracy method:
 * Average of (a) volatility-weighted mean (weight = stdev of Win% in window clamp(plies/10, 2, 8), clamped 0.5–12)
 * and (b) harmonic mean (values >= 1).
 */
export function computeGameAccuracy(
  whiteWinProbsByPly: readonly number[],
  sideMoves: ReadonlyArray<{ plyIndex: number; accuracy: number }>
): number {
  if (sideMoves.length === 0) return 0;

  const totalPlies = Math.max(1, whiteWinProbsByPly.length - 1);
  const windowSize = clamp(Math.round(totalPlies / 10), 2, 8);

  let weightedSum = 0;
  let totalWeight = 0;
  let reciprocalSum = 0;

  for (const move of sideMoves) {
    const endIdx = clamp(move.plyIndex, 0, whiteWinProbsByPly.length - 1);
    const startIdx = Math.max(0, endIdx - windowSize + 1);
    const slice = whiteWinProbsByPly.slice(startIdx, endIdx + 1);
    // Ensure at least 2 values if available so opening moves get a real window
    const effectiveSlice =
      slice.length < 2 && whiteWinProbsByPly.length >= 2
        ? whiteWinProbsByPly.slice(0, Math.min(windowSize, whiteWinProbsByPly.length))
        : slice;

    const volWeight = clamp(stdev(effectiveSlice), 0.5, 12);
    weightedSum += volWeight * move.accuracy;
    totalWeight += volWeight;

    reciprocalSum += 1 / Math.max(1, move.accuracy);
  }

  const volatilityWeightedMean = totalWeight > 0 ? weightedSum / totalWeight : 0;
  const harmonicMean = sideMoves.length / reciprocalSum;
  return clamp((volatilityWeightedMean + harmonicMean) / 2, 0, 100);
}

/**
 * Endgame if <= 6 pieces excluding kings and pawns; else opening if ply <= 20; else middlegame.
 * Fast zero-allocation implementation scanning the FEN board field directly.
 */
export function getGamePhase(fen: string, ply: number): GamePhase {
  const spaceIdx = fen.indexOf(' ');
  const board = spaceIdx > 0 ? fen.slice(0, spaceIdx) : fen;
  let minorAndMajorCount = 0;
  for (let i = 0; i < board.length; i++) {
    const ch = board.charCodeAt(i);
    // Q=81 R=82 B=66 N=78 q=113 r=114 b=98 n=110
    if (
      ch === 81 || ch === 82 || ch === 66 || ch === 78 ||
      ch === 113 || ch === 114 || ch === 98 || ch === 110
    ) {
      minorAndMajorCount++;
      if (minorAndMajorCount > 6) {
        return ply <= 20 ? 'opening' : 'middlegame';
      }
    }
  }
  return 'endgame';
}

export function createEmptyMoveClassCounts(): MoveClassCounts {
  return {
    book: 0,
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
  };
}

export interface GradedMoveItem {
  ply: number; // 1..N
  moverColor: 'w' | 'b';
  fenBefore: string;
  accuracy: number;
  classification: MoveClass;
}

export function computeSideSummary(
  whiteWinProbsByPly: readonly number[],
  allMoves: readonly GradedMoveItem[],
  sideColor: 'w' | 'b',
  ratings?: EloRatings
): SideSummary {
  const counts = createEmptyMoveClassCounts();
  const sideEntries: Array<{ plyIndex: number; accuracy: number }> = [];
  const opponentEntries: Array<{ plyIndex: number; accuracy: number }> = [];
  const phaseBuckets: Record<GamePhase, Array<{ plyIndex: number; accuracy: number }>> = {
    opening: [],
    middlegame: [],
    endgame: []
  };

  for (const m of allMoves) {
    if (m.moverColor !== sideColor) {
      opponentEntries.push({ plyIndex: m.ply, accuracy: m.accuracy });
      continue;
    }
    counts[m.classification]++;
    const entry = { plyIndex: m.ply, accuracy: m.accuracy };
    sideEntries.push(entry);
    const phase = getGamePhase(m.fenBefore, m.ply);
    phaseBuckets[phase].push(entry);
  }

  const accuracy = computeGameAccuracy(whiteWinProbsByPly, sideEntries);
  const opponentAccuracy =
    opponentEntries.length > 0 ? computeGameAccuracy(whiteWinProbsByPly, opponentEntries) : null;
  const playerElo = sideColor === 'w' ? ratings?.white : ratings?.black;
  const opponentElo = sideColor === 'w' ? ratings?.black : ratings?.white;

  const phaseAcc = (bucket: ReadonlyArray<{ plyIndex: number; accuracy: number }>): number | null => {
    if (bucket.length === 0) return null;
    return computeGameAccuracy(whiteWinProbsByPly, bucket);
  };

  return {
    accuracy,
    eloEstimate: estimateElo(accuracy, sideEntries.length, {
      playerElo,
      opponentElo,
      totalGameMoves: Math.ceil(allMoves.length / 2),
      opponentAccuracy
    }),
    moveCount: sideEntries.length,
    phaseAccuracy: {
      opening: phaseAcc(phaseBuckets.opening),
      middlegame: phaseAcc(phaseBuckets.middlegame),
      endgame: phaseAcc(phaseBuckets.endgame)
    },
    counts
  };
}
