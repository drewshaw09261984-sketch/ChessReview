import { Chess, type Color, type PieceSymbol } from 'chess.js';

export const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100
};

interface CellPiece {
  type: PieceSymbol;
  color: Color;
}

export type BoardGrid = Array<Array<CellPiece | null>>;

function squareToCoords(square: string): { rank: number; file: number } {
  const file = square.charCodeAt(0) - 97; // 0..7 (a..h)
  const rank = 8 - Number.parseInt(square[1] ?? '1', 10); // 0..7 (8..1)
  return { rank, file };
}

function inBounds(rank: number, file: number): boolean {
  return rank >= 0 && rank < 8 && file >= 0 && file < 8;
}

export function parseFenGrid(fen: string): BoardGrid {
  const spaceIdx = fen.indexOf(' ');
  const placement = spaceIdx > 0 ? fen.slice(0, spaceIdx) : fen;
  const grid: BoardGrid = Array.from({ length: 8 }, () => new Array<CellPiece | null>(8).fill(null));
  let rank = 0;
  let file = 0;
  for (let i = 0; i < placement.length; i++) {
    const ch = placement.charCodeAt(i);
    if (ch === 47) { // '/'
      rank++;
      file = 0;
    } else if (ch >= 49 && ch <= 56) { // '1'..'8'
      file += ch - 48;
    } else if (rank < 8 && file < 8) {
      const lower = ch >= 65 && ch <= 90 ? ch + 32 : ch;
      const color: Color = ch >= 65 && ch <= 90 ? 'w' : 'b';
      const type = String.fromCharCode(lower) as PieceSymbol;
      if (type === 'p' || type === 'n' || type === 'b' || type === 'r' || type === 'q' || type === 'k') {
        grid[rank]![file] = { type, color };
        file++;
      }
    }
  }
  return grid;
}

function cloneGrid(grid: BoardGrid): BoardGrid {
  return grid.map((row) => row.slice());
}

const KNIGHT_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1]
];

const ORTHO_DIRS: ReadonlyArray<readonly [number, number]> = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1]
];

const DIAG_DIRS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1]
];

const ALL_DIRS: ReadonlyArray<readonly [number, number]> = [...DIAG_DIRS, ...ORTHO_DIRS];

const KING_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1]
];

function hasAnyAttacker(
  grid: BoardGrid,
  targetRank: number,
  targetFile: number,
  color: Color
): boolean {
  return findLeastValuableAttacker(grid, targetRank, targetFile, color) !== null;
}

function findLeastValuableAttacker(
  grid: BoardGrid,
  targetRank: number,
  targetFile: number,
  color: Color
): { rank: number; file: number; type: PieceSymbol } | null {
  // 1. Pawns (rank 0 is rank 8, rank 7 is rank 1)
  // White pawns attack upwards (from targetRank + 1), Black pawns attack downwards (from targetRank - 1)
  const pawnSourceRank = color === 'w' ? targetRank + 1 : targetRank - 1;
  for (const df of [-1, 1]) {
    const pf = targetFile + df;
    if (inBounds(pawnSourceRank, pf)) {
      const cell = grid[pawnSourceRank]?.[pf];
      if (cell && cell.color === color && cell.type === 'p') {
        return { rank: pawnSourceRank, file: pf, type: 'p' };
      }
    }
  }

  // 2. Knights
  for (const [dr, df] of KNIGHT_OFFSETS) {
    const r = targetRank + dr;
    const f = targetFile + df;
    if (inBounds(r, f)) {
      const cell = grid[r]?.[f];
      if (cell && cell.color === color && cell.type === 'n') {
        return { rank: r, file: f, type: 'n' };
      }
    }
  }

  // 3. Bishops (closest along diagonals)
  for (const [dr, df] of DIAG_DIRS) {
    let r = targetRank + dr;
    let f = targetFile + df;
    while (inBounds(r, f)) {
      const cell = grid[r]?.[f];
      if (cell) {
        if (cell.color === color && cell.type === 'b') {
          return { rank: r, file: f, type: 'b' };
        }
        break;
      }
      r += dr;
      f += df;
    }
  }

  // 4. Rooks (closest along orthogonals)
  for (const [dr, df] of ORTHO_DIRS) {
    let r = targetRank + dr;
    let f = targetFile + df;
    while (inBounds(r, f)) {
      const cell = grid[r]?.[f];
      if (cell) {
        if (cell.color === color && cell.type === 'r') {
          return { rank: r, file: f, type: 'r' };
        }
        break;
      }
      r += dr;
      f += df;
    }
  }

  // 5. Queens (along diagonals or orthogonals)
  for (const [dr, df] of ALL_DIRS) {
    let r = targetRank + dr;
    let f = targetFile + df;
    while (inBounds(r, f)) {
      const cell = grid[r]?.[f];
      if (cell) {
        if (cell.color === color && cell.type === 'q') {
          return { rank: r, file: f, type: 'q' };
        }
        break;
      }
      r += dr;
      f += df;
    }
  }

  // 6. King
  for (const [dr, df] of KING_OFFSETS) {
    const r = targetRank + dr;
    const f = targetFile + df;
    if (inBounds(r, f)) {
      const cell = grid[r]?.[f];
      if (cell && cell.color === color && cell.type === 'k') {
        return { rank: r, file: f, type: 'k' };
      }
    }
  }

  return null;
}

/**
 * Static Exchange Evaluation (in pawn units) operating on a pre-parsed BoardGrid.
 * Clones the 8x8 pointer grid rather than instantiating chess.js.
 */
export function staticExchangeEvalFromGrid(sourceGrid: BoardGrid, moveUci: string): number {
  const fromSq = moveUci.slice(0, 2);
  const toSq = moveUci.slice(2, 4);
  const promotion = moveUci.length === 5 ? (moveUci[4] as PieceSymbol) : undefined;

  const grid = cloneGrid(sourceGrid);
  const from = squareToCoords(fromSq);
  const to = squareToCoords(toSq);

  const attacker = grid[from.rank]?.[from.file];
  if (!attacker) return 0;

  let targetPiece = grid[to.rank]?.[to.file] ?? null;
  let capturedValue = targetPiece ? PIECE_VALUES[targetPiece.type] : 0;

  // Handle en passant capture
  if (attacker.type === 'p' && from.file !== to.file && !targetPiece) {
    const epRank = from.rank;
    const epFile = to.file;
    const epPawn = grid[epRank]?.[epFile];
    if (epPawn && epPawn.type === 'p') {
      capturedValue = PIECE_VALUES.p;
      grid[epRank]![epFile] = null;
    }
  }

  const landedType: PieceSymbol = promotion ?? attacker.type;
  const promoBonus = promotion ? PIECE_VALUES[promotion] - PIECE_VALUES.p : 0;

  const gains: number[] = [capturedValue + promoBonus];
  let pieceOnSquareValue = PIECE_VALUES[landedType];

  // Apply initial move on the swap grid
  grid[from.rank]![from.file] = null;
  grid[to.rank]![to.file] = { type: landedType, color: attacker.color };

  let sideToCapture: Color = attacker.color === 'w' ? 'b' : 'w';

  while (true) {
    const nextAttacker = findLeastValuableAttacker(grid, to.rank, to.file, sideToCapture);
    if (!nextAttacker) break;

    const opponentColor: Color = sideToCapture === 'w' ? 'b' : 'w';
    if (nextAttacker.type === 'k') {
      // King cannot legally capture on `to` if the opponent still attacks `to`
      grid[nextAttacker.rank]![nextAttacker.file] = null;
      const defended = hasAnyAttacker(grid, to.rank, to.file, opponentColor);
      if (defended) {
        break;
      }
    } else {
      grid[nextAttacker.rank]![nextAttacker.file] = null;
    }

    const prevGain = gains[gains.length - 1] ?? 0;
    gains.push(pieceOnSquareValue - prevGain);

    // Note: if pawn reaches back rank in deeper swap, value remains pawn for standard SEE simplicity
    pieceOnSquareValue = PIECE_VALUES[nextAttacker.type];
    grid[to.rank]![to.file] = { type: nextAttacker.type, color: sideToCapture };
    sideToCapture = opponentColor;
  }

  for (let i = gains.length - 1; i >= 1; i--) {
    gains[i - 1] = -Math.max(-(gains[i - 1] ?? 0), gains[i] ?? 0);
  }

  return gains[0] ?? 0;
}

/**
 * Static Exchange Evaluation (in pawn units) for a specific move played on `fen`.
 * Returns net material gain for the side playing `moveUci`.
 */
export function staticExchangeEval(fen: string, moveUci: string): number {
  return staticExchangeEvalFromGrid(parseFenGrid(fen), moveUci);
}

export function capturedPieceValueFromGrid(grid: BoardGrid, moveUci: string): number {
  const fromSq = moveUci.slice(0, 2);
  const toSq = moveUci.slice(2, 4);
  const from = squareToCoords(fromSq);
  const to = squareToCoords(toSq);
  const mover = grid[from.rank]?.[from.file];
  const target = grid[to.rank]?.[to.file];
  if (target) return PIECE_VALUES[target.type];
  if (mover?.type === 'p' && from.file !== to.file) return PIECE_VALUES.p;
  return 0;
}

export function capturedPieceValue(fenBefore: string, moveUci: string): number {
  return capturedPieceValueFromGrid(parseFenGrid(fenBefore), moveUci);
}

/**
 * Computes `opponent's best SEE capture minus what this move took`.
 */
export function computeSacrificeMargin(
  fenBefore: string,
  fenAfter: string,
  moveUci: string,
  precomputedAfter?: Chess
): number {
  const took = capturedPieceValue(fenBefore, moveUci);
  const chessAfter = precomputedAfter ?? new Chess(fenAfter);
  const gridAfter = parseFenGrid(fenAfter);
  const oppCaptures = chessAfter.moves({ verbose: true }).filter((m) => m.isCapture());

  let bestOppSee = 0;
  for (const cap of oppCaptures) {
    const oppUci = `${cap.from}${cap.to}${cap.promotion ?? ''}`;
    const see = staticExchangeEvalFromGrid(gridAfter, oppUci);
    if (see > bestOppSee) {
      bestOppSee = see;
    }
  }

  return bestOppSee - took;
}
