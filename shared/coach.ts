import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import { PIECE_VALUES, staticExchangeEval } from './see';
import type { MoveClass, Score, TerminalState } from './types';
import {
  computeMoveWinProbMetrics,
  isForcedMateAgainst,
  isForcedMateFor,
  mateInMovesFor
} from './winProb';

export interface SanStep {
  uci: string;
  san: string;
  fenAfter: string;
}

export interface CoachFollowUp {
  startFen: string;
  movesUci: string[];
  movesSan: string[];
}

export interface CoachFeedback {
  headline: string;
  detail: string;
  tag: 'allowed-mate' | 'missed-mate' | 'sacrifice' | 'hanging-piece' | 'missed-fork' | 'missed-material' | 'best-line' | 'book' | 'good';
  followUp: CoachFollowUp | null;
}

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king'
};

export function uciLineToSan(fen: string, pvUci: readonly string[], maxMoves: number = 8): SanStep[] {
  const steps: SanStep[] = [];
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return steps;
  }

  for (const raw of pvUci.slice(0, maxMoves)) {
    const uci = raw.trim();
    if (uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length === 5 ? uci[4] : undefined;
    try {
      const moved = chess.move(promotion ? { from, to, promotion } : { from, to });
      steps.push({
        uci,
        san: moved.san,
        fenAfter: chess.fen()
      });
    } catch {
      break;
    }
  }
  return steps;
}

export function formatSanLine(steps: readonly SanStep[], maxPlies: number = 5): string {
  return steps
    .slice(0, maxPlies)
    .map((s) => s.san)
    .join(' ');
}

function uciToSingleSan(fen: string, uci: string): string {
  const steps = uciLineToSan(fen, [uci], 1);
  return steps[0]?.san ?? uci;
}

function findHangingPiece(
  fenAfter: string,
  victimColor: Color
): { square: string; pieceName: string; gain: number } | null {
  let chess: Chess;
  try {
    chess = new Chess(fenAfter);
  } catch {
    return null;
  }

  if (chess.turn() === victimColor) return null;

  const captures = chess.moves({ verbose: true }).filter((m) => m.isCapture());
  let best: { square: string; pieceName: string; gain: number } | null = null;

  for (const cap of captures) {
    const capUci = `${cap.from}${cap.to}${cap.promotion ?? ''}`;
    const see = staticExchangeEval(fenAfter, capUci);
    if (see < 1) continue;
    const target = chess.get(cap.to as Square);
    if (!target || target.color !== victimColor || target.type === 'k') continue;
    // Report hanging major/minor pieces (>=3) or clean undefended pawns when SEE >= 1
    if (PIECE_VALUES[target.type] >= 3 || see >= 1) {
      if (!best || see > best.gain) {
        best = {
          square: cap.to,
          pieceName: PIECE_NAMES[target.type],
          gain: see
        };
      }
    }
  }

  return best && best.gain >= 3 ? best : null;
}

function findMissedForkOrMaterial(
  fenBefore: string,
  bestUci: string
): { kind: 'fork' | 'material'; targets: string[] } | null {
  let chess: Chess;
  try {
    chess = new Chess(fenBefore);
  } catch {
    return null;
  }

  const moverColor = chess.turn();
  const oppColor: Color = moverColor === 'w' ? 'b' : 'w';
  const from = bestUci.slice(0, 2);
  const to = bestUci.slice(2, 4);
  const promotion = bestUci.length === 5 ? bestUci[4] : undefined;

  let moved;
  try {
    moved = chess.move(promotion ? { from, to, promotion } : { from, to });
  } catch {
    return null;
  }

  // Check if the moved piece attacks >= 2 valuable enemy pieces from its destination square
  const destSquare = moved.to as Square;
  const attackerVal = PIECE_VALUES[moved.piece];
  const forkedTargets: string[] = [];

  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== oppColor) continue;
      if (cell.type === 'p') continue;
      const attackers = chess.attackers(destSquare, moverColor);
      void attackers;
      // Check if our moved piece on destSquare attacks this enemy square
      if (chess.attackers(cell.square, moverColor).includes(destSquare)) {
        if (cell.type === 'k' || PIECE_VALUES[cell.type] > attackerVal || chess.attackers(cell.square, oppColor).length === 0) {
          forkedTargets.push(`${PIECE_NAMES[cell.type]} on ${cell.square}`);
        }
      }
    }
  }

  if (forkedTargets.length >= 2) {
    return { kind: 'fork', targets: forkedTargets.slice(0, 2) };
  }

  const bestSee = staticExchangeEval(fenBefore, bestUci);
  if (bestSee >= 2) {
    return { kind: 'material', targets: [] };
  }

  return null;
}

export interface GenerateCoachInput {
  ply: number;
  fenBefore: string;
  fenAfter: string;
  moveUci: string;
  moveSan: string;
  classification?: MoveClass | null;
  beforeScore: Score;
  beforeTerminal?: TerminalState | null;
  afterScore: Score;
  afterTerminal?: TerminalState | null;
  bestPv: readonly string[];
  secondScore: Score | null;
  afterBestPv?: readonly string[];
}

export function generateCoachFeedback(input: GenerateCoachInput): CoachFeedback {
  const {
    ply,
    fenBefore,
    fenAfter,
    moveUci,
    moveSan,
    classification,
    beforeScore,
    beforeTerminal,
    afterScore,
    afterTerminal,
    bestPv,
    secondScore,
    afterBestPv = []
  } = input;

  const moverColor = new Chess(fenBefore).turn();
  const bestUci = bestPv[0] ?? null;
  const bestSan = bestUci ? uciToSingleSan(fenBefore, bestUci) : moveSan;
  const bestSteps = uciLineToSan(fenBefore, bestPv, 6);
  const bestLineStr = formatSanLine(bestSteps, 5);
  const bestFollowUp: CoachFollowUp | null =
    bestSteps.length > 0
      ? {
          startFen: fenBefore,
          movesUci: bestSteps.map((s) => s.uci),
          movesSan: bestSteps.map((s) => s.san)
        }
      : null;

  const afterSteps = uciLineToSan(fenAfter, afterBestPv, 6);
  const afterLineStr = formatSanLine(afterSteps, 5);
  const afterFollowUp: CoachFollowUp | null =
    afterSteps.length > 0
      ? {
          startFen: fenAfter,
          movesUci: afterSteps.map((s) => s.uci),
          movesSan: afterSteps.map((s) => s.san)
        }
      : null;

  if (ply <= 0) {
    return {
      headline: 'Starting Position',
      detail: 'Play moves or run a full game review to inspect board-verified coaching.',
      tag: 'good',
      followUp: bestFollowUp
    };
  }

  if (classification === 'book') {
    return {
      headline: `Book Move (${moveSan})`,
      detail: bestLineStr ? `Standard theory. Main continuation: ${bestLineStr}.` : 'Standard opening theory.',
      tag: 'book',
      followUp: afterFollowUp
    };
  }

  const hadMateAgainstBefore = isForcedMateAgainst(beforeScore, beforeTerminal, moverColor);
  const hasMateAgainstAfter = isForcedMateAgainst(afterScore, afterTerminal, moverColor);
  if (!hadMateAgainstBefore && hasMateAgainstAfter) {
    const oppColor: Color = moverColor === 'w' ? 'b' : 'w';
    const mateIn = mateInMovesFor(afterScore, oppColor);
    const mateLabel = mateIn !== null ? ` in ${mateIn}` : '';
    return {
      headline: `Allowed Forced Mate${mateLabel}`,
      detail: afterLineStr
        ? `${moveSan} allows forced mate${mateLabel}: ${afterLineStr}. Best was ${bestSan}: ${bestLineStr}.`
        : `${moveSan} allows forced mate${mateLabel}. Best was ${bestSan}: ${bestLineStr}.`,
      tag: 'allowed-mate',
      followUp: afterFollowUp ?? bestFollowUp
    };
  }

  const prevMateIn = mateInMovesFor(beforeScore, moverColor);
  const stillHasMateAfter = isForcedMateFor(afterScore, afterTerminal, moverColor);
  if (prevMateIn !== null && prevMateIn <= 5 && !stillHasMateAfter) {
    return {
      headline: `Missed Mate in ${prevMateIn}`,
      detail: bestLineStr
        ? `Had forced mate in ${prevMateIn} with ${bestSan}: ${bestLineStr}.`
        : `Had forced mate in ${prevMateIn} with ${bestSan}.`,
      tag: 'missed-mate',
      followUp: bestFollowUp
    };
  }

  if (classification === 'brilliant') {
    return {
      headline: `Brilliant Sacrifice (${moveSan})`,
      detail: afterLineStr
        ? `${moveSan} sacrifices material for a decisive continuation: ${afterLineStr}.`
        : `${moveSan} sacrifices material for a winning attack.`,
      tag: 'sacrifice',
      followUp: afterFollowUp
    };
  }

  const metrics = computeMoveWinProbMetrics({
    beforeScore,
    beforeTerminal,
    afterScore,
    afterTerminal,
    bestMoveUci: bestUci,
    secondScore,
    playedUci: moveUci,
    moverColor
  });

  if (metrics.delta > 2.5 || classification === 'inaccuracy' || classification === 'mistake' || classification === 'miss' || classification === 'blunder') {
    const hanging = findHangingPiece(fenAfter, moverColor);
    if (hanging) {
      return {
        headline: `Hanging ${hanging.pieceName} on ${hanging.square}`,
        detail: `${moveSan} leaves the ${hanging.pieceName} on ${hanging.square} hanging. Best was ${bestSan}: ${bestLineStr}.`,
        tag: 'hanging-piece',
        followUp: bestFollowUp
      };
    }

    if (bestUci && bestUci !== moveUci) {
      const missedTactic = findMissedForkOrMaterial(fenBefore, bestUci);
      if (missedTactic?.kind === 'fork') {
        return {
          headline: `Missed Fork (${bestSan})`,
          detail: `Best was ${bestSan} (forking ${missedTactic.targets.join(' and ')}): ${bestLineStr}.`,
          tag: 'missed-fork',
          followUp: bestFollowUp
        };
      }
      if (missedTactic?.kind === 'material') {
        return {
          headline: `Missed Material (${bestSan})`,
          detail: `Best was ${bestSan} winning material: ${bestLineStr}.`,
          tag: 'missed-material',
          followUp: bestFollowUp
        };
      }
    }

    return {
      headline: `Best was ${bestSan}`,
      detail: bestLineStr ? `Best was ${bestSan}: ${bestLineStr}.` : `Best was ${bestSan}.`,
      tag: 'best-line',
      followUp: bestFollowUp
    };
  }

  if (metrics.playedPv1 || metrics.delta <= 0.5) {
    return {
      headline: classification === 'great' ? `Great Move (${moveSan})` : `Best Move (${moveSan})`,
      detail: afterLineStr ? `Strongest continuation: ${afterLineStr}.` : `Played the engine top choice (${moveSan}).`,
      tag: 'good',
      followUp: afterFollowUp
    };
  }

  return {
    headline: `Best was ${bestSan}`,
    detail: bestLineStr ? `Best was ${bestSan}: ${bestLineStr}.` : `Best was ${bestSan}.`,
    tag: 'best-line',
    followUp: bestFollowUp
  };
}
