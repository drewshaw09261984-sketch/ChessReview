import { Chess, validateFen, type Color, type Square } from 'chess.js';
import type { Score, TerminalState } from './types';

export type ValidatedPosition =
  | {
      ok: true;
      fen: string;
      moves: string[];
      finalFen: string;
      sideToMove: Color;
      terminal: TerminalState | null;
      terminalScore: Score | null;
    }
  | {
      ok: false;
      error: string;
    };

const UCI_MOVE_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

function hasNewlineOrNull(value: string): boolean {
  return /[\r\n\0]/.test(value);
}

function findCastlingMismatch(chess: Chess, castlingField: string): string | null {
  if (castlingField === '-') return null;

  const whiteKing = chess.get('e1');
  const blackKing = chess.get('e8');

  if (castlingField.includes('K')) {
    const rook = chess.get('h1');
    if (whiteKing?.type !== 'k' || whiteKing.color !== 'w' || rook?.type !== 'r' || rook.color !== 'w') {
      return 'Invalid castling right K: requires white king on e1 and white rook on h1.';
    }
  }
  if (castlingField.includes('Q')) {
    const rook = chess.get('a1');
    if (whiteKing?.type !== 'k' || whiteKing.color !== 'w' || rook?.type !== 'r' || rook.color !== 'w') {
      return 'Invalid castling right Q: requires white king on e1 and white rook on a1.';
    }
  }
  if (castlingField.includes('k')) {
    const rook = chess.get('h8');
    if (blackKing?.type !== 'k' || blackKing.color !== 'b' || rook?.type !== 'r' || rook.color !== 'b') {
      return 'Invalid castling right k: requires black king on e8 and black rook on h8.';
    }
  }
  if (castlingField.includes('q')) {
    const rook = chess.get('a8');
    if (blackKing?.type !== 'k' || blackKing.color !== 'b' || rook?.type !== 'r' || rook.color !== 'b') {
      return 'Invalid castling right q: requires black king on e8 and black rook on a8.';
    }
  }

  return null;
}

function hasPawnOnBackRank(chess: Chess): boolean {
  for (const file of FILES) {
    const r1 = chess.get(`${file}1` as Square);
    const r8 = chess.get(`${file}8` as Square);
    if (r1?.type === 'p' || r8?.type === 'p') {
      return true;
    }
  }
  return false;
}

export function evaluateTerminalState(chess: Chess): {
  terminal: TerminalState | null;
  terminalScore: Score | null;
} {
  if (!chess.isGameOver()) {
    return { terminal: null, terminalScore: null };
  }

  if (chess.isCheckmate()) {
    const winner: Color = chess.turn() === 'w' ? 'b' : 'w';
    return {
      terminal: { outcome: 'checkmate', winner },
      terminalScore: { mate: 0 }
    };
  }

  if (chess.isStalemate()) {
    return {
      terminal: { outcome: 'stalemate', winner: null },
      terminalScore: { cp: 0 }
    };
  }

  return {
    terminal: { outcome: 'draw', winner: null },
    terminalScore: { cp: 0 }
  };
}

export function validatePositionInput(rawFen: string, rawMoves: readonly string[] = []): ValidatedPosition {
  if (typeof rawFen !== 'string') {
    return { ok: false, error: 'FEN must be a string.' };
  }
  if (hasNewlineOrNull(rawFen)) {
    return { ok: false, error: 'FEN must not contain newlines or control characters.' };
  }

  const fen = rawFen.trim();
  if (!fen) {
    return { ok: false, error: 'FEN cannot be empty.' };
  }

  const fenFields = fen.split(/\s+/);
  if (fenFields.length !== 6) {
    return { ok: false, error: `Invalid FEN: expected 6 space-separated fields, got ${fenFields.length}.` };
  }
  const normalizedFen = fenFields.join(' ');

  const fenCheck = validateFen(normalizedFen);
  if (!fenCheck.ok) {
    return { ok: false, error: fenCheck.error ?? 'Invalid FEN.' };
  }

  let chess: Chess;
  try {
    chess = new Chess(normalizedFen);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to load FEN.'
    };
  }

  const whiteKings = chess.findPiece({ type: 'k', color: 'w' });
  const blackKings = chess.findPiece({ type: 'k', color: 'b' });
  if (whiteKings.length !== 1 || blackKings.length !== 1) {
    return {
      ok: false,
      error: `Invalid FEN: expected 1 white king and 1 black king, found ${whiteKings.length} white and ${blackKings.length} black.`
    };
  }

  if (hasPawnOnBackRank(chess)) {
    return { ok: false, error: 'Invalid FEN: pawns cannot be placed on rank 1 or rank 8.' };
  }

  const castlingField = fenFields[2] ?? '-';
  const castlingError = findCastlingMismatch(chess, castlingField);
  if (castlingError) {
    return { ok: false, error: castlingError };
  }

  const epField = fenFields[3] ?? '-';
  if (epField !== '-') {
    const file = epField[0];
    const rank = epField[1];
    const side = chess.turn();
    const expectedRank = side === 'b' ? '3' : '6';
    if (!file || rank !== expectedRank || epField.length !== 2) {
      return { ok: false, error: `Invalid FEN: illegal en-passant square "${epField}".` };
    }
    const epSq = epField as Square;
    const pawnSq = `${file}${side === 'b' ? '4' : '5'}` as Square;
    const originSq = `${file}${side === 'b' ? '2' : '7'}` as Square;
    const expectedPawnColor: Color = side === 'b' ? 'w' : 'b';
    const pawn = chess.get(pawnSq);
    if (chess.get(epSq) || chess.get(originSq) || pawn?.type !== 'p' || pawn.color !== expectedPawnColor) {
      return { ok: false, error: `Invalid FEN: en-passant square "${epField}" is inconsistent with board pieces.` };
    }
  }

  const sideToMove = chess.turn();
  const opponent: Color = sideToMove === 'w' ? 'b' : 'w';
  const opponentKingSquare = opponent === 'w' ? whiteKings[0] : blackKings[0];
  if (!opponentKingSquare) {
    return { ok: false, error: 'Invalid FEN: missing opponent king square.' };
  }
  if (chess.isAttacked(opponentKingSquare, sideToMove)) {
    return { ok: false, error: 'Invalid FEN: side not to move cannot already be in check.' };
  }

  const validatedMoves: string[] = [];
  for (const rawMove of rawMoves) {
    if (typeof rawMove !== 'string' || hasNewlineOrNull(rawMove)) {
      return { ok: false, error: 'Move list contains invalid characters.' };
    }
    const move = rawMove.trim();
    if (!UCI_MOVE_RE.test(move)) {
      return { ok: false, error: `Invalid UCI move format: "${move}".` };
    }
    const from = move.slice(0, 2);
    const to = move.slice(2, 4);
    const promotion = move.length === 5 ? move[4] : undefined;
    try {
      chess.move(promotion ? { from, to, promotion } : { from, to });
    } catch {
      return { ok: false, error: `Illegal move in sequence: "${move}".` };
    }
    validatedMoves.push(move);
  }

  const { terminal, terminalScore } = evaluateTerminalState(chess);

  return {
    ok: true,
    fen: normalizedFen,
    moves: validatedMoves,
    finalFen: chess.fen(),
    sideToMove: chess.turn(),
    terminal,
    terminalScore
  };
}
