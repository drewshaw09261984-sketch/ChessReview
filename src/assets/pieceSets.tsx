import type { PieceRenderObject } from 'react-chessboard';
import type { PieceStyleId } from '../../shared/types';

import cyberBB from './cyber/cyber_bishop_black.png';
import cyberBK from './cyber/cyber_king_black.png';
import cyberBN from './cyber/cyber_knight_black.png';
import cyberBP from './cyber/cyber_pawn_black.png';
import cyberBQ from './cyber/cyber_queen_black.png';
import cyberBR from './cyber/cyber_rook_black.png';
import cyberWB from './cyber/white_cyber_bishop.png';
import cyberWK from './cyber/white_cyber_king.png';
import cyberWN from './cyber/white_cyber_knight.png';
import cyberWP from './cyber/white_cyber_pawn.png';
import cyberWQ from './cyber/white_cyber_queen.png';
import cyberWR from './cyber/white_cyber_rook.png';

import polyBB from './poly/black_bishop_poly.png';
import polyBK from './poly/black_king_poly.png';
import polyBN from './poly/black_knight_poly.png';
import polyBP from './poly/black_pawn_poly.png';
import polyBQ from './poly/black_queen_poly.png';
import polyBR from './poly/black_rook_poly.png';
import polyWB from './poly/white_bishop_poly.png';
import polyWK from './poly/white_king_poly.png';
import polyWN from './poly/white_knight_poly.png';
import polyWP from './poly/white_pawn_poly.png';
import polyWQ from './poly/white_queen_poly.png';
import polyWR from './poly/white_rook_poly.png';

const CYBER_IMAGES = {
  bB: cyberBB,
  bK: cyberBK,
  bN: cyberBN,
  bP: cyberBP,
  bQ: cyberBQ,
  bR: cyberBR,
  wB: cyberWB,
  wK: cyberWK,
  wN: cyberWN,
  wP: cyberWP,
  wQ: cyberWQ,
  wR: cyberWR
} as const;

const POLY_IMAGES = {
  bB: polyBB,
  bK: polyBK,
  bN: polyBN,
  bP: polyBP,
  bQ: polyBQ,
  bR: polyBR,
  wB: polyWB,
  wK: polyWK,
  wN: polyWN,
  wP: polyWP,
  wQ: polyWQ,
  wR: polyWR
} as const;

function buildImagePieceRenderers(
  images: Record<keyof typeof CYBER_IMAGES, string>,
  labelPrefix: string
): PieceRenderObject {
  const renderers: PieceRenderObject = {};
  for (const [pieceCode, src] of Object.entries(images)) {
    renderers[pieceCode] = () => (
      <div className="flex h-full w-full items-center justify-center p-[4%]">
        <img
          src={src}
          alt={`${labelPrefix} ${pieceCode}`}
          className="h-full w-full select-none object-contain"
          draggable={false}
        />
      </div>
    );
  }
  return renderers;
}

export const CUSTOM_PIECE_SETS: Partial<Record<PieceStyleId, PieceRenderObject>> = {
  cyber: buildImagePieceRenderers(CYBER_IMAGES, 'Cyber'),
  poly: buildImagePieceRenderers(POLY_IMAGES, 'Poly')
};

export const PIECE_SET_PREVIEWS: Partial<Record<PieceStyleId, string[]>> = {
  cyber: [cyberWK, cyberWQ, cyberWN, cyberBK, cyberBQ, cyberBN],
  poly: [polyWK, polyWQ, polyWN, polyBK, polyBQ, polyBN]
};

export const PIECE_SET_IMAGES: Partial<Record<PieceStyleId, Record<string, string>>> = {
  cyber: CYBER_IMAGES,
  poly: POLY_IMAGES
};
