import { Chess, type PieceSymbol } from 'chess.js';
import type { MoveClass, SavedReviewRecord, Score, TerminalState } from './types';
import { computeMoveWinProbMetrics } from './winProb';

export const RETRY_ELIGIBLE_CLASSES = new Set<MoveClass>([
  'inaccuracy',
  'mistake',
  'miss',
  'blunder'
]);

export const MAX_ACCEPTED_RETRY_DELTA = 2.5;

export interface RetryTarget {
  ply: number;
  moverColor: 'w' | 'b';
  fenBefore: string;
  actualMoveUci: string;
  actualMoveSan: string;
  classification: MoveClass;
  beforeScore: Score;
  beforeTerminal: TerminalState | null;
  bestPv: string[];
  bestSan: string;
  secondScore: Score | null;
}

export interface RetryAttemptEvaluation {
  accepted: boolean;
  delta: number;
  reason: string;
}

const PIECE_LABELS: Record<PieceSymbol, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King'
};

function uciToSanSafe(fen: string, uci: string): string {
  try {
    const chess = new Chess(fen);
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length === 5 ? uci[4] : undefined;
    const moved = chess.move(promotion ? { from, to, promotion } : { from, to });
    return moved.san;
  } catch {
    return uci;
  }
}

export function extractRetryTargets(
  review: SavedReviewRecord,
  playerColor: 'w' | 'b'
): RetryTarget[] {
  const sorted = [...review.positions].sort((a, b) => a.ply - b.ply);
  const targets: RetryTarget[] = [];

  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const curr = sorted[i]!;
    if (!curr.moveUci || !curr.classification) continue;
    if (!RETRY_ELIGIBLE_CLASSES.has(curr.classification)) continue;

    const moverColor = new Chess(prev.fen).turn();
    if (moverColor !== playerColor) continue;

    const bestUci = prev.bestPv[0] ?? '';
    targets.push({
      ply: curr.ply,
      moverColor,
      fenBefore: prev.fen,
      actualMoveUci: curr.moveUci,
      actualMoveSan: uciToSanSafe(prev.fen, curr.moveUci),
      classification: curr.classification,
      beforeScore: prev.bestScore,
      beforeTerminal: prev.terminal ?? null,
      bestPv: prev.bestPv,
      bestSan: bestUci ? uciToSanSafe(prev.fen, bestUci) : '',
      secondScore: prev.secondScore
    });
  }

  return targets;
}

export function evaluateRetryMoveWithScores(params: {
  target: RetryTarget;
  attemptUci: string;
  afterScore: Score;
  afterTerminal?: TerminalState | null;
}): RetryAttemptEvaluation {
  const { target, attemptUci, afterScore, afterTerminal } = params;
  const bestUci = target.bestPv[0] ?? null;

  if (bestUci && attemptUci === bestUci) {
    return {
      accepted: true,
      delta: 0,
      reason: `Best move (${target.bestSan})!`
    };
  }

  const metrics = computeMoveWinProbMetrics({
    beforeScore: target.beforeScore,
    beforeTerminal: target.beforeTerminal,
    afterScore,
    afterTerminal,
    bestMoveUci: bestUci,
    secondScore: target.secondScore,
    playedUci: attemptUci,
    moverColor: target.moverColor
  });

  if (metrics.delta <= MAX_ACCEPTED_RETRY_DELTA) {
    return {
      accepted: true,
      delta: metrics.delta,
      reason: `Strong alternative (Δ = ${metrics.delta.toFixed(1)}%).`
    };
  }

  return {
    accepted: false,
    delta: metrics.delta,
    reason: `Drops ${metrics.delta.toFixed(1)}% Win% — try a sharper move.`
  };
}

export function getRetryHintDetails(target: RetryTarget, stage: 0 | 1 | 2): {
  pieceSquare: string | null;
  pieceLabel: string | null;
  arrow: { from: string; to: string } | null;
} {
  const bestUci = target.bestPv[0];
  if (!bestUci || bestUci.length < 4 || stage === 0) {
    return { pieceSquare: null, pieceLabel: null, arrow: null };
  }

  const from = bestUci.slice(0, 2);
  const to = bestUci.slice(2, 4);
  let pieceLabel: string | null = null;
  try {
    const chess = new Chess(target.fenBefore);
    const piece = chess.get(from as Parameters<Chess['get']>[0]);
    if (piece) {
      pieceLabel = PIECE_LABELS[piece.type];
    }
  } catch {
    pieceLabel = null;
  }

  if (stage === 1) {
    return { pieceSquare: from, pieceLabel, arrow: null };
  }

  return { pieceSquare: from, pieceLabel, arrow: { from, to } };
}
