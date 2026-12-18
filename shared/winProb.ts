import type { Score, TerminalState } from './types';

const WIN_PROB_COEFF = -0.00368208;
const CP_CLAMP = 1000;

export function clampCp(cp: number): number {
  return Math.max(-CP_CLAMP, Math.min(CP_CLAMP, cp));
}

export function ratingAdjustedSteepness(rating: number): number {
  const normalized = Math.max(400, Math.min(2800, Number.isFinite(rating) ? rating : 1500));
  return WIN_PROB_COEFF * (0.65 + 0.35 * normalized / 1500);
}

export function cpToExpectedPoints(cp: number, rating: number = 1500): number {
  const clamped = clampCp(cp);
  const k = ratingAdjustedSteepness(rating);
  const ep = 1 / (1 + Math.exp(k * clamped));
  return Math.max(0, Math.min(1, ep));
}

export function scoreToExpectedPoints(
  score: Score,
  rating: number = 1500,
  terminal?: TerminalState | null
): number {
  if (terminal) {
    if (terminal.outcome === 'checkmate') {
      return terminal.winner === 'w' ? 1 : terminal.winner === 'b' ? 0 : 0.5;
    }
    return 0.5;
  }

  if ('mate' in score) {
    if (score.mate === 0) return 0.5;
    if (score.mate > 0) {
      return Math.max(0.95, 0.985 - 0.005 * Math.max(0, score.mate - 1));
    }
    return Math.min(0.05, 0.001 * Math.max(0, Math.abs(score.mate) - 1));
  }

  return cpToExpectedPoints(score.cp, rating);
}

export function scoreToWhiteWinProb(score: Score, terminal?: TerminalState | null): number {
  if (terminal) {
    if (terminal.outcome === 'checkmate') {
      return terminal.winner === 'w' ? 100 : 0;
    }
    return 50;
  }

  if ('mate' in score) {
    if (score.mate > 0) return 100;
    if (score.mate < 0) return 0;
    return 50;
  }

  const clamped = clampCp(score.cp);
  return 100 / (1 + Math.exp(WIN_PROB_COEFF * clamped));
}

export function scoreToMoverWinProb(
  score: Score,
  terminal: TerminalState | null | undefined,
  moverColor: 'w' | 'b'
): number {
  const whiteWin = scoreToWhiteWinProb(score, terminal);
  return moverColor === 'w' ? whiteWin : 100 - whiteWin;
}

export function isForcedMateAgainst(
  score: Score,
  terminal: TerminalState | null | undefined,
  victimColor: 'w' | 'b'
): boolean {
  if (terminal?.outcome === 'checkmate') {
    return terminal.winner !== null && terminal.winner !== victimColor;
  }
  if ('mate' in score) {
    return victimColor === 'w' ? score.mate < 0 : score.mate > 0;
  }
  return false;
}

export function isForcedMateFor(
  score: Score,
  terminal: TerminalState | null | undefined,
  sideColor: 'w' | 'b'
): boolean {
  if (terminal?.outcome === 'checkmate') {
    return terminal.winner === sideColor;
  }
  if ('mate' in score) {
    return sideColor === 'w' ? score.mate > 0 : score.mate < 0;
  }
  return false;
}

export function mateInMovesFor(score: Score, sideColor: 'w' | 'b'): number | null {
  if (!('mate' in score) || score.mate === 0) return null;
  if (sideColor === 'w' && score.mate > 0) return score.mate;
  if (sideColor === 'b' && score.mate < 0) return Math.abs(score.mate);
  return null;
}

export interface MoveWinProbMetrics {
  before: number;
  after: number;
  alt: number;
  delta: number;
  playedPv1: boolean;
}

export function computeMoveWinProbMetrics(params: {
  beforeScore: Score;
  beforeTerminal?: TerminalState | null;
  afterScore: Score;
  afterTerminal?: TerminalState | null;
  bestMoveUci: string | null;
  secondScore: Score | null;
  playedUci: string;
  moverColor: 'w' | 'b';
}): MoveWinProbMetrics {
  const {
    beforeScore,
    beforeTerminal,
    afterScore,
    afterTerminal,
    bestMoveUci,
    secondScore,
    playedUci,
    moverColor
  } = params;

  const playedPv1 = bestMoveUci !== null && playedUci === bestMoveUci;
  const before = scoreToMoverWinProb(beforeScore, beforeTerminal, moverColor);
  const after = playedPv1 ? before : scoreToMoverWinProb(afterScore, afterTerminal, moverColor);
  const delta = Math.max(0, before - after);

  const alt = playedPv1
    ? secondScore !== null
      ? scoreToMoverWinProb(secondScore, null, moverColor)
      : before
    : before;

  return {
    before,
    after,
    alt,
    delta,
    playedPv1
  };
}

export function formatScore(score: Score, terminal?: TerminalState | null): string {
  if (terminal) {
    if (terminal.outcome === 'checkmate') {
      return terminal.winner === 'w' ? '1-0' : '0-1';
    }
    return '0.00';
  }

  if ('mate' in score) {
    if (score.mate > 0) return `+M${score.mate}`;
    if (score.mate < 0) return `-M${Math.abs(score.mate)}`;
    return 'M0';
  }

  const pawns = score.cp / 100;
  const sign = pawns > 0 ? '+' : '';
  return `${sign}${pawns.toFixed(2)}`;
}

export function formatEvalBarLabel(score: Score, terminal?: TerminalState | null): string {
  if (terminal) {
    if (terminal.outcome === 'checkmate') {
      return terminal.winner === 'w' ? '1-0' : '0-1';
    }
    return '0.0';
  }

  if ('mate' in score) {
    if (score.mate > 0) return `M${score.mate}`;
    if (score.mate < 0) return `-M${Math.abs(score.mate)}`;
    return 'M0';
  }

  const pawns = score.cp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  const sign = pawns > 0 ? '+' : '';
  return `${sign}${pawns.toFixed(1)}`;
}
