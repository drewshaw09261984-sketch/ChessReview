import { createHash } from 'node:crypto';
import { Chess } from 'chess.js';
import { validatePositionInput } from '../../shared/fenValidation';
import { detectGameOpening } from '../../shared/openings';
import type { UpsertGameInput } from '../db/database';
import { extractCanonicalSourceGameUrl, splitMultiGamePgn } from '../db/gameDedup';

export type ParsedPasteResult =
  | {
      kind: 'fen';
      fen: string;
    }
  | {
      kind: 'pgn';
      game: UpsertGameInput;
    };

export type ParsedBulkPasteResult =
  | {
      kind: 'fen';
      fen: string;
    }
  | {
      kind: 'pgn';
      games: UpsertGameInput[];
      failedCount: number;
    };

export function detectOpeningFromHistory(
  startFen: string,
  history: ReadonlyArray<{ san: string }>,
  headers: Record<string, string | undefined>
): { eco: string; opening: string } {
  const headerEco = headers.ECO?.trim();
  const headerOpening = headers.Opening?.trim();
  if (headerEco && headerOpening) {
    return { eco: headerEco, opening: headerOpening };
  }

  const replay = new Chess(startFen);
  const fens: string[] = [replay.fen()];
  const maxPly = Math.min(history.length, 32);
  for (let i = 0; i < maxPly; i++) {
    replay.move(history[i]!.san);
    fens.push(replay.fen());
  }

  const detected = detectGameOpening(fens);
  return {
    eco: headerEco || detected.eco,
    opening: headerOpening || detected.name
  };
}

export function extractOpeningFromPgn(pgn: string): { eco: string; opening: string } {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const headers = chess.getHeaders();
  const startFen =
    typeof headers.FEN === 'string' && headers.FEN.trim().length > 0
      ? headers.FEN.trim()
      : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  return detectOpeningFromHistory(startFen, chess.history({ verbose: true }), headers);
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

  const { eco, opening } = detectOpeningFromHistory(startCheck.fen, history, headers);
  const canonicalMovetext = history.map((m) => m.san).join(' ');
  const sourceId = createHash('sha256').update(trimmed).digest('hex').slice(0, 24);
  const sourceGameUrl = extractCanonicalSourceGameUrl(trimmed);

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
      playedAt: headers.UTCDate?.trim() || headers.Date?.trim() || '',
      sourceGameUrl,
      canonicalMovetext
    }
  };
}

export function parsePgnOrFenBulk(rawText: string): ParsedBulkPasteResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Paste a valid PGN or FEN string.');
  }

  // Single-line 6-field FEN check
  if (!trimmed.includes('\n') && !trimmed.includes('[') && trimmed.split(/\s+/).length === 6) {
    const single = parsePgnOrFenPaste(trimmed);
    if (single.kind === 'fen') {
      return single;
    }
  }

  const chunks = splitMultiGamePgn(trimmed);
  if (chunks.length <= 1) {
    const single = parsePgnOrFenPaste(trimmed);
    if (single.kind === 'fen') return single;
    return { kind: 'pgn', games: [single.game], failedCount: 0 };
  }

  const games: UpsertGameInput[] = [];
  let failedCount = 0;
  let lastError: string | null = null;

  for (const chunk of chunks) {
    try {
      const parsed = parsePgnOrFenPaste(chunk);
      if (parsed.kind === 'pgn') {
        games.push(parsed.game);
      } else {
        failedCount++;
      }
    } catch (err) {
      failedCount++;
      lastError = err instanceof Error ? err.message : 'Invalid PGN.';
    }
  }

  if (games.length === 0) {
    throw new Error(lastError ?? 'No valid PGN games found in input.');
  }

  return { kind: 'pgn', games, failedCount };
}
