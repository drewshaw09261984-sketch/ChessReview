import { Chess, type Square } from 'chess.js';
import { computeMoveAccuracy, computeSideSummary, type GradedMoveItem } from './accuracy';
import { detectGameOpening, lookupOpeningByFen } from './openings';
import { computeSacrificeMargin } from './see';
import type {
  MoveClass,
  MoveClassificationMetadata,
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
  scoreToExpectedPoints,
  scoreToWhiteWinProb
} from './winProb';

export const CLASSIFIER_VERSION = 3;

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
  playerRating?: number;
}

export interface ClassifiedMoveResult {
  classification: MoveClass;
  accuracy: number;
  delta: number;
  before: number;
  after: number;
  alt: number;
  epLoss: number;
  metadata: MoveClassificationMetadata;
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

function isRetreatMove(moveUci: string, moverColor: 'w' | 'b'): boolean {
  const fromRank = Number.parseInt(moveUci[1] ?? '1', 10);
  const toRank = Number.parseInt(moveUci[3] ?? '1', 10);
  return moverColor === 'w' ? toRank < fromRank : toRank > fromRank;
}

function createsFork(fenAfter: string, moveUci: string, moverColor: 'w' | 'b'): boolean {
  const chess = new Chess(fenAfter);
  const to = moveUci.slice(2, 4);
  let attackedCount = 0;

  for (let rowIndex = 0; rowIndex < 8; rowIndex++) {
    for (let columnIndex = 0; columnIndex < 8; columnIndex++) {
      const piece = chess.board()[rowIndex]?.[columnIndex];
      if (
        piece &&
        piece.color !== moverColor &&
        piece.type !== 'k' &&
        piece.type !== 'p' &&
        chess.isAttacked(
          `${String.fromCharCode(97 + columnIndex)}${8 - rowIndex}` as Square,
          moverColor
        )
      ) {
        attackedCount++;
      }
    }
  }

  return attackedCount >= 2 && chess.isAttacked(to as Square, moverColor);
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
    yourWinProbBeforeOppError,
    playerRating = 1500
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
  const whiteBeforeEp = scoreToExpectedPoints(beforeScore, playerRating, beforeTerminal);
  const whiteAfterEp = scoreToExpectedPoints(afterScore, playerRating, afterTerminal);
  const beforeEp = moverColor === 'w' ? whiteBeforeEp : 1 - whiteBeforeEp;
  const afterEp = moverColor === 'w' ? whiteAfterEp : 1 - whiteAfterEp;
  const epLoss = playedPv1 ? 0 : Math.max(0, beforeEp - afterEp);

  const secondWhiteEp =
    secondScore === null ? beforeEp : scoreToExpectedPoints(secondScore, playerRating, null);
  const altEp = moverColor === 'w' ? secondWhiteEp : 1 - secondWhiteEp;
  const pvGap = Math.max(0, beforeEp - altEp);

  const chessBefore = new Chess(fenBefore);
  const chessAfter = new Chess(fenAfter);
  const isCapture = chessBefore
    .moves({ verbose: true })
    .some((move) => `${move.from}${move.to}${move.promotion ?? ''}` === moveUci && move.isCapture());
  const isRecapture = isMoveRecapture(fenBefore, moveUci, prevMoveUci, prevMoveWasCapture);
  const isRetreat = isRetreatMove(moveUci, moverColor);
  const isSacrifice = computeSacrificeMargin(fenBefore, fenAfter, moveUci) >= 2;
  const createsThreat =
    isSacrifice ||
    chessAfter.isCheck() ||
    isForcedMateFor(afterScore, afterTerminal, moverColor) ||
    createsFork(fenAfter, moveUci, moverColor);

  const accuracy = computeMoveAccuracy(epLoss * 100);
  const makeResult = (
    classification: MoveClass,
    triggerReason: string | null = null
  ): ClassifiedMoveResult => ({
    classification,
    accuracy,
    delta,
    before,
    after,
    alt,
    epLoss,
    metadata: {
      isSacrifice,
      isCapture,
      isRecapture,
      isRetreat,
      createsThreat,
      pvGap,
      epLoss,
      triggerReason
    }
  });

  if (ply <= 32 && epLoss <= 0.05 && lookupOpeningByFen(fenAfter) !== null) {
    return makeResult('book', 'Move exists in the local opening index');
  }

  const hadMateAgainstBefore = isForcedMateAgainst(beforeScore, beforeTerminal, moverColor);
  const hasMateAgainstAfter = isForcedMateAgainst(afterScore, afterTerminal, moverColor);
  if (!hadMateAgainstBefore && hasMateAgainstAfter) {
    return makeResult('blunder');
  }

  if (
    epLoss <= 0.02 &&
    isSacrifice &&
    afterEp >= 0.35 &&
    beforeEp < 0.985 &&
    altEp < 0.65 &&
    new Chess(fenBefore).moves().length >= 2
  ) {
    return makeResult('brilliant', 'Good piece sacrifice');
  }

  const gameChanging =
    (beforeEp < 0.35 && afterEp >= 0.45) ||
    (beforeEp >= 0.35 && beforeEp < 0.65 && afterEp >= 0.65);
  if (
    gameChanging ||
    (playedPv1 && pvGap >= 0.15 && !isRecapture)
  ) {
    return makeResult('great', gameChanging ? 'Decisive position change' : 'Only good move');
  }

  if (
    epLoss > 0.02 &&
    epLoss <= 0.10 &&
    !playedPv1 &&
    createsThreat &&
    !isRecapture &&
    !isRetreat
  ) {
    return makeResult('tricky', 'Creates a difficult tactical threat');
  }

  const prevMateIn = mateInMovesFor(beforeScore, moverColor);
  const stillHasMateAfter = isForcedMateFor(afterScore, afterTerminal, moverColor);
  if ((prevMateIn !== null && prevMateIn <= 5 && !stillHasMateAfter) ||
      (oppLastDelta !== null && oppLastDelta > 11 &&
       yourWinProbBeforeOppError !== null && beforeEp >= 0.65 && afterEp < 0.65)) {
    return makeResult('miss', 'Missed a winning chance');
  }

  if (playedPv1 || epLoss === 0) return makeResult('best', 'Matches engine PV1');
  if (epLoss <= 0.02) return makeResult('excellent');
  if (epLoss <= 0.05) return makeResult('good');
  if (epLoss <= 0.10) return makeResult('inaccuracy');
  if (epLoss <= 0.20) return makeResult('mistake');
  return makeResult('blunder');
}

export function gradeGamePositions(
  positions: readonly PositionAnalysisRecord[],
  ratings?: { w: number; b: number }
): {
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
      yourWinProbBeforeOppError,
      playerRating: ratings?.[moverColor] ?? 1500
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
