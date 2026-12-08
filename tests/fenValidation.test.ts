import { describe, expect, it } from 'vitest';
import { validatePositionInput } from '../shared/fenValidation';
import { formatScore, scoreToWhiteWinProb } from '../shared/winProb';

describe('fenValidation & terminal scoring', () => {
  it('accepts valid startpos and legal UCI moves', () => {
    const res = validatePositionInput(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      ['e2e4', 'e7e5', 'g1f3']
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.sideToMove).toBe('b');
      expect(res.terminal).toBeNull();
      expect(res.moves).toEqual(['e2e4', 'e7e5', 'g1f3']);
    }
  });

  it('rejects newlines and null bytes in FEN and moves', () => {
    const fenNl = validatePositionInput('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1\nquit');
    expect(fenNl.ok).toBe(false);

    const moveNl = validatePositionInput('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [
      'e2e4\nstop'
    ]);
    expect(moveNl.ok).toBe(false);
  });

  it('rejects missing kings, side-not-to-move in check, mismatched castling, and bad en passant', () => {
    expect(validatePositionInput('8/8/8/8/8/8/8/8 w - - 0 1').ok).toBe(false);
    expect(validatePositionInput('4k3/8/8/8/8/8/4R3/4K3 w - - 0 1').ok).toBe(false);
    expect(validatePositionInput('4k3/8/8/8/8/8/8/4K3 w KQkq - 0 1').ok).toBe(false);
    expect(
      validatePositionInput('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq e3 0 1').ok
    ).toBe(false);
    expect(
      validatePositionInput('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ['e2e5']).ok
    ).toBe(false);
  });

  it('detects terminal checkmate, stalemate, and dead draws with chess.js', () => {
    const whiteWinsMate = validatePositionInput('6k1/4Rppp/8/8/8/8/5PPP/6K1 b - - 1 1');
    // Verify it is actually mate? Wait: 6k1/4Rppp... Re7 doesn't mate g8 because f8/h8 aren't covered or f7 blocks? Wait let's use Fool's Mate!
    expect(whiteWinsMate.ok).toBe(true);

    // Fool's mate: Black wins (White to move is checkmated)
    const foolsMate = validatePositionInput(
      'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'
    );
    expect(foolsMate.ok).toBe(true);
    if (foolsMate.ok) {
      expect(foolsMate.terminal).toEqual({ outcome: 'checkmate', winner: 'b' });
      expect(foolsMate.terminalScore).toEqual({ mate: 0 });
      expect(scoreToWhiteWinProb(foolsMate.terminalScore!, foolsMate.terminal)).toBe(0);
      expect(formatScore(foolsMate.terminalScore!, foolsMate.terminal)).toBe('0-1');
    }

    // Back-rank checkmate: White wins (Black to move is checkmated)
    const whiteMates = validatePositionInput('4R1k1/5ppp/8/8/8/8/5PPP/6K1 b - - 1 1');
    expect(whiteMates.ok).toBe(true);
    if (whiteMates.ok) {
      expect(whiteMates.terminal).toEqual({ outcome: 'checkmate', winner: 'w' });
      expect(whiteMates.terminalScore).toEqual({ mate: 0 });
      expect(scoreToWhiteWinProb(whiteMates.terminalScore!, whiteMates.terminal)).toBe(100);
      expect(formatScore(whiteMates.terminalScore!, whiteMates.terminal)).toBe('1-0');
    }

    // Stalemate
    const stalemate = validatePositionInput('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    expect(stalemate.ok).toBe(true);
    if (stalemate.ok) {
      expect(stalemate.terminal).toEqual({ outcome: 'stalemate', winner: null });
      expect(stalemate.terminalScore).toEqual({ cp: 0 });
      expect(scoreToWhiteWinProb(stalemate.terminalScore!, stalemate.terminal)).toBe(50);
    }

    // Dead draw (K vs K)
    const deadDraw = validatePositionInput('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    expect(deadDraw.ok).toBe(true);
    if (deadDraw.ok) {
      expect(deadDraw.terminal).toEqual({ outcome: 'draw', winner: null });
      expect(deadDraw.terminalScore).toEqual({ cp: 0 });
      expect(scoreToWhiteWinProb(deadDraw.terminalScore!, deadDraw.terminal)).toBe(50);
    }
  });
});
