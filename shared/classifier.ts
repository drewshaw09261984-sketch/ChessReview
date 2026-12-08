import { Chess } from 'chess.js';
import { computeMoveAccuracy, computeSideSummary, type GradedMoveItem } from './accuracy';
import { detectGameOpening, lookupOpeningByFen } from './openings';
import { computeSacrificeMargin } from './see';
import type {
  MoveClass,
  PositionAnalysisRecord,
  ReviewSummary,
  Score,
  StoredPositionRow,
  TerminalState
} from './types';
import {
  computeMoveWinProbMetrics,
  isForcedMateAgainst,
  isForcedMateFor,
  mateInMovesFor,
  scoreToWhiteWinProb
} from './winProb';

export const CLASSIFIER_VERSION = 1;

export interface ClassifyMoveInput {
  ply: number; // 1-based move ply
  moverColor: 'w' | 'b';
  fenBefore: string;
  fenAfter: string;
  moveUci: string;
  prevMoveUci: string | null;
  prevMoveWasCapture: boolean;
  beforeScore: Score;
  beforeTerminal?: TerminalState | null;
  afterScore: Score;
  afterTerminal?: TerminalState | null;
  bestMoveUci: string | null;
  secondScore: Score | null;
  oppLastDelta: number | null;
  yourWinProbBeforeOppError: number | null;
}

export interface ClassifiedMoveResult {
  classification: MoveClass;
  accuracy: number;
  delta: number;
  before: number;
  after: number;
  alt: number;
}

function isMoveRecapture(
  fenBefore: string,
  moveUci: string,
  prevMoveUci: string | null,
  prevMoveWasCapture: boolean
): boolean {
  if (!prevMoveWasCapture || !prevMoveUci || prevMoveUci.length < 4) return false;
  const prevTo = prevMoveUci.slice(2, 4);
  const currentTo = moveUci.slice(2, 4);
  if (currentTo !== prevTo) return false;

  const chess = new Chess(fenBefore);
  const from = moveUci.slice(0, 2);
  const to = moveUci.slice(2, 4);
  const promotion = moveUci.length === 5 ? moveUci[4] : undefined;
  try {
    const move = chess.move(promotion ? { from, to, promotion } : { from, to });
    return move.isCapture();
  } catch {
    return false;
  }
}

function isCaptureMove(fenBefore: string, moveUci: string): boolean {
  const chess = new Chess(fenBefore);
  const from = moveUci.slice(0, 2);
  const to = moveUci.slice(2, 4);
  const promotion = moveUci.length === 5 ? moveUci[4] : undefined;
  try {
    const move = chess.move(promotion ? { from, to, promotion } : { from, to });
    return move.isCapture();
  } catch {
    return false;
  }
}

export function classifyMove(input: ClassifyMoveInput): ClassifiedMoveResult {
  const {
    ply,
    moverColor,
    fenBefore,
    fenAfter,
    moveUci,
    prevMoveUci,
    prevMoveWasCapture,
    beforeScore,
    beforeTerminal,
    afterScore,
    afterTerminal,
    bestMoveUci,
    secondScore,
    oppLastDelta,
    yourWinProbBeforeOppError
  } = input;

  const metrics = computeMoveWinProbMetrics({
    beforeScore,
    beforeTerminal,
    afterScore,
    afterTerminal,
    bestMoveUci,
    secondScore,
    playedUci: moveUci,
    moverColor
  });

  const { before, after, alt, delta, playedPv1 } = metrics;
  const accuracy = computeMoveAccuracy(delta);

  // 1. book: ply <= 32, resulting position is in the opening index, delta <= 5.5
  if (ply <= 32 && delta <= 5.5 && lookupOpeningByFen(fenAfter) !== null) {
    return { classification: 'book', accuracy, delta, before, after, alt };
  }

  // 2. blunder: allows a forced mate that didn't exist
  const hadMateAgainstBefore = isForcedMateAgainst(beforeScore, beforeTerminal, moverColor);
  const hasMateAgainstAfter = isForcedMateAgainst(afterScore, afterTerminal, moverColor);
  if (!hadMateAgainstBefore && hasMateAgainstAfter) {
    return { classification: 'blunder', accuracy, delta, before, after, alt };
  }

  // 3. miss: had mate in <= 5 and lost it
  const prevMateIn = mateInMovesFor(beforeScore, moverColor);
  const stillHasMateAfter = isForcedMateFor(afterScore, afterTerminal, moverColor);
  if (prevMateIn !== null && prevMateIn <= 5 && !stillHasMateAfter) {
    return { classification: 'miss', accuracy, delta, before, after, alt };
  }

  const legalMoveCount = new Chess(fenBefore).moves().length;

  // 4. brilliant: delta <= 0.2; sacrifices >= 2 points (opponent's best SEE capture minus what this move took); after >= 50; alt < 90; >= 2 legal moves
  if (delta <= 0.2 && after >= 50 && alt < 90 && legalMoveCount >= 2) {
    const sacrificeMargin = computeSacrificeMargin(fenBefore, fenAfter, moveUci);
    if (sacrificeMargin >= 2) {
      return { classification: 'brilliant', accuracy, delta, before, after, alt };
    }
  }

  // 5. great: played PV1; before - alt >= 15; >= 2 legal moves; not a recapture
  if (
    playedPv1 &&
    before - alt >= 15 &&
    legalMoveCount >= 2 &&
    !isMoveRecapture(fenBefore, moveUci, prevMoveUci, prevMoveWasCapture)
  ) {
    return { classification: 'great', accuracy, delta, before, after, alt };
  }

  // 6. best: PV1 or delta <= 0.5
  if (playedPv1 || delta <= 0.5) {
    return { classification: 'best', accuracy, delta, before, after, alt };
  }

  // 7. miss: opponent's last delta > 11; your delta >= 10; after >= (your Win% before their error - 5)
  if (
    oppLastDelta !== null &&
    oppLastDelta > 11 &&
    delta >= 10 &&
    yourWinProbBeforeOppError !== null &&
    after >= yourWinProbBeforeOppError - 5
  ) {
    return { classification: 'miss', accuracy, delta, before, after, alt };
  }

  // 8-12. delta thresholds
  if (delta <= 2.5) return { classification: 'excellent', accuracy, delta, before, after, alt };
  if (delta <= 5.5) return { classification: 'good', accuracy, delta, before, after, alt };
  if (delta <= 11) return { classification: 'inaccuracy', accuracy, delta, before, after, alt };
  if (delta <= 20) return { classification: 'mistake', accuracy, delta, before, after, alt };
  return { classification: 'blunder', accuracy, delta, before, after, alt };
}

export function gradeGamePositions(positions: readonly PositionAnalysisRecord[]): {
  gradedPositions: StoredPositionRow[];
  summary: ReviewSummary;
} {
  if (positions.length === 0) {
    throw new Error('Cannot grade an empty position list.');
  }

  const sorted = [...positions].sort((a, b) => a.ply - b.ply);
  const startPos = sorted[0]!;
  const gradedPositions: StoredPositionRow[] = [
    {
      ...startPos,
      classification: null,
      accuracy: null
    }
  ];

  const whiteWinProbsByPly: number[] = [
    scoreToWhiteWinProb(startPos.bestScore, startPos.terminal)
  ];
  const gradedMoves: GradedMoveItem[] = [];

  let prevDelta: number | null = null;
  let prevMoverBeforeWhiteWinProb: number | null = null;
  let prevMoveUci: string | null = null;
  let prevMoveWasCapture = false;

  for (let i = 1; i < sorted.length; i++) {
    const prevPos = sorted[i - 1]!;
    const currPos = sorted[i]!;
    const moveUci = currPos.moveUci;
    if (!moveUci) {
      throw new Error(`Missing moveUci at ply ${currPos.ply}`);
    }

    const moverColor = new Chess(prevPos.fen).turn();
    const yourWinProbBeforeOppError =
      prevMoverBeforeWhiteWinProb === null
        ? null
        : moverColor === 'w'
          ? prevMoverBeforeWhiteWinProb
          : 100 - prevMoverBeforeWhiteWinProb;

    const result = classifyMove({
      ply: currPos.ply,
      moverColor,
      fenBefore: prevPos.fen,
      fenAfter: currPos.fen,
      moveUci,
      prevMoveUci,
      prevMoveWasCapture,
      beforeScore: prevPos.bestScore,
      beforeTerminal: prevPos.terminal,
      afterScore: currPos.bestScore,
      afterTerminal: currPos.terminal,
      bestMoveUci: prevPos.bestPv[0] ?? null,
      secondScore: prevPos.secondScore,
      oppLastDelta: prevDelta,
      yourWinProbBeforeOppError
    });

    const whiteWinAfter = scoreToWhiteWinProb(currPos.bestScore, currPos.terminal);
    whiteWinProbsByPly.push(whiteWinAfter);

    gradedPositions.push({
      ...currPos,
      classification: result.classification,
      accuracy: result.accuracy
    });

    gradedMoves.push({
      ply: currPos.ply,
      moverColor,
      fenBefore: prevPos.fen,
      accuracy: result.accuracy,
      classification: result.classification
    });

    prevMoverBeforeWhiteWinProb = scoreToWhiteWinProb(prevPos.bestScore, prevPos.terminal);
    prevDelta = result.delta;
    prevMoveWasCapture = isCaptureMove(prevPos.fen, moveUci);
    prevMoveUci = moveUci;
  }

  const opening = detectGameOpening(sorted.map((p) => p.fen));
  const white = computeSideSummary(whiteWinProbsByPly, gradedMoves, 'w');
  const black = computeSideSummary(whiteWinProbsByPly, gradedMoves, 'b');

  return {
    gradedPositions,
    summary: {
      eco: opening.eco,
      opening: opening.name,
      white,
      black
    }
  };
}
