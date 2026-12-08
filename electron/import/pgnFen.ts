import { createHash } from 'node:crypto';
import { Chess } from 'chess.js';
import { validatePositionInput } from '../../shared/fenValidation';
import { detectGameOpening } from '../../shared/openings';
import type { UpsertGameInput } from '../db/database';

export type ParsedPasteResult =
  | {
      kind: 'fen';
      fen: string;
    }
  | {
      kind: 'pgn';
      game: UpsertGameInput;
    };

export function extractOpeningFromPgn(pgn: string): { eco: string; opening: string } {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const headers = chess.getHeaders();
  const startFen =
    typeof headers.FEN === 'string' && headers.FEN.trim().length > 0
      ? headers.FEN.trim()
      : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const replay = new Chess(startFen);
  const fens: string[] = [replay.fen()];
  for (const move of chess.history({ verbose: true })) {
    replay.move(move.san);
    fens.push(replay.fen());
  }

  const detected = detectGameOpening(fens);
  return {
    eco: headers.ECO?.trim() || detected.eco,
    opening: headers.Opening?.trim() || detected.name
  };
}

export function parsePgnOrFenPaste(rawText: string): ParsedPasteResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Paste a valid PGN or FEN string.');
  }

  // Heuristic: single-line 6-field string without move dots/headers -> try FEN validation first
  if (!trimmed.includes('\n') && !trimmed.includes('[') && trimmed.split(/\s+/).length === 6) {
    const fenCheck = validatePositionInput(trimmed);
    if (fenCheck.ok) {
      return { kind: 'fen', fen: fenCheck.fen };
    }
    // If it looked like a FEN (contains '/' board ranks), return the specific FEN validation error
    if (trimmed.includes('/')) {
      throw new Error(fenCheck.error);
    }
  }

  const chess = new Chess();
  try {
    chess.loadPgn(trimmed);
  } catch (err) {
    throw new Error(err instanceof Error ? `Invalid PGN: ${err.message}` : 'Invalid PGN.');
  }

  const history = chess.history({ verbose: true });
  if (history.length === 0) {
    throw new Error('PGN contains no valid moves (if pasting a FEN, ensure all 6 FEN fields are present).');
  }

  const headers = chess.getHeaders();
  const startFen =
    typeof headers.FEN === 'string' && headers.FEN.trim().length > 0
      ? headers.FEN.trim()
      : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const startCheck = validatePositionInput(startFen);
  if (!startCheck.ok) {
    throw new Error(`Invalid starting FEN in PGN: ${startCheck.error}`);
  }

  const { eco, opening } = extractOpeningFromPgn(trimmed);
  const sourceId = createHash('sha256').update(trimmed).digest('hex').slice(0, 24);

  return {
    kind: 'pgn',
    game: {
      source: 'pgn',
      sourceId,
      pgn: trimmed,
      white: headers.White?.trim() || 'White',
      black: headers.Black?.trim() || 'Black',
      result: headers.Result?.trim() || '*',
      eco,
      opening,
      playedAt: headers.UTCDate?.trim() || headers.Date?.trim() || ''
    }
  };
}
