import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { detectGameOpening, fenToEpd, lookupOpeningByFen } from '../shared/openings';

describe('openings EPD index (lichess-org/chess-openings CC0)', () => {
  it('indexes intermediate and terminal positions by EPD', () => {
    const chess = new Chess();
    const fens: string[] = [chess.fen()];
    for (const san of ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']) {
      chess.move(san);
      fens.push(chess.fen());
    }

    expect(lookupOpeningByFen(fens[1]!)).toEqual({ eco: 'B00', name: "King's Pawn Game" });
    expect(lookupOpeningByFen(fens[5]!)).toEqual({ eco: 'C60', name: 'Ruy Lopez' });
    expect(detectGameOpening(fens)).toEqual({ eco: 'C60', name: 'Ruy Lopez' });
  });

  it('normalizes FEN to 4-field EPD and resolves non-EP fallback', () => {
    const epd = fenToEpd('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    expect(epd).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -');
    expect(
      lookupOpeningByFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1')
    ).toEqual({ eco: 'B00', name: "King's Pawn Game" });
  });
});
