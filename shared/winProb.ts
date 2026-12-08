import type { Score, TerminalState } from './types';

const WIN_PROB_COEFF = -0.00368208;
const CP_CLAMP = 1000;

export function clampCp(cp: number): number {
  return Math.max(-CP_CLAMP, Math.min(CP_CLAMP, cp));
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
