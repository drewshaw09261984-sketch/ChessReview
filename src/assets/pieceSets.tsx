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

import polyBB from './poly/poly-b-b.webp';
import polyBK from './poly/poly-b-k.webp';
import polyBN from './poly/poly-b-n.webp';
import polyBP from './poly/poly-b-p.webp';
import polyBQ from './poly/poly-b-q.webp';
import polyBR from './poly/poly-b-r.webp';
import polyWB from './poly/poly-w-b.webp';
import polyWK from './poly/poly-w-k.webp';
import polyWN from './poly/poly-w-n.webp';
import polyWP from './poly/poly-w-p.webp';
import polyWQ from './poly/poly-w-q.webp';
import polyWR from './poly/poly-w-r.webp';

import dracoBB from './draco/draco-b-b.webp';
import dracoBK from './draco/draco-b-k.webp';
import dracoBN from './draco/draco-b-n.webp';
import dracoBP from './draco/draco-b-p.webp';
import dracoBQ from './draco/draco-b-q.webp';
import dracoBR from './draco/draco-b-r.webp';
import dracoWB from './draco/draco-w-b.webp';
import dracoWK from './draco/draco-w-k.webp';
import dracoWN from './draco/draco-w-n.webp';
import dracoWP from './draco/draco-w-p.webp';
import dracoWQ from './draco/draco-w-q.webp';
import dracoWR from './draco/draco-w-r.webp';

import majestyBB from './majesty/majesty-b-b.webp';
import majestyBK from './majesty/majesty-b-k.webp';
import majestyBN from './majesty/majesty-b-n.webp';
import majestyBP from './majesty/majesty-b-p.webp';
import majestyBQ from './majesty/majesty-b-q.webp';
import majestyBR from './majesty/majesty-b-r.webp';
import majestyWB from './majesty/majesty-w-b.webp';
import majestyWK from './majesty/majesty-w-k.webp';
import majestyWN from './majesty/majesty-w-n.webp';
import majestyWP from './majesty/majesty-w-p.webp';
import majestyWQ from './majesty/majesty-w-q.webp';
import majestyWR from './majesty/majesty-w-r.webp';

import toyStoryBB from './toy_story/toy_story-b-b.webp';
import toyStoryBK from './toy_story/toy_story-b-k.webp';
import toyStoryBN from './toy_story/toy_story-b-n.webp';
import toyStoryBP from './toy_story/toy_story-b-p.webp';
import toyStoryBQ from './toy_story/toy_story-b-q.webp';
import toyStoryBR from './toy_story/toy_story-b-r.webp';
import toyStoryWB from './toy_story/toy_story-w-b.webp';
import toyStoryWK from './toy_story/toy_story-w-k.webp';
import toyStoryWN from './toy_story/toy_story-w-n.webp';
import toyStoryWP from './toy_story/toy_story-w-p.webp';
import toyStoryWQ from './toy_story/toy_story-w-q.webp';
import toyStoryWR from './toy_story/toy_story-w-r.webp';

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

const DRACO_IMAGES = {
  bB: dracoBB,
  bK: dracoBK,
  bN: dracoBN,
  bP: dracoBP,
  bQ: dracoBQ,
  bR: dracoBR,
  wB: dracoWB,
  wK: dracoWK,
  wN: dracoWN,
  wP: dracoWP,
  wQ: dracoWQ,
  wR: dracoWR
} as const;

const MAJESTY_IMAGES = {
  bB: majestyBB,
  bK: majestyBK,
  bN: majestyBN,
  bP: majestyBP,
  bQ: majestyBQ,
  bR: majestyBR,
  wB: majestyWB,
  wK: majestyWK,
  wN: majestyWN,
  wP: majestyWP,
  wQ: majestyWQ,
  wR: majestyWR
} as const;

const TOY_STORY_IMAGES = {
  bB: toyStoryBB,
  bK: toyStoryBK,
  bN: toyStoryBN,
  bP: toyStoryBP,
  bQ: toyStoryBQ,
  bR: toyStoryBR,
  wB: toyStoryWB,
  wK: toyStoryWK,
  wN: toyStoryWN,
  wP: toyStoryWP,
  wQ: toyStoryWQ,
  wR: toyStoryWR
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
  poly: buildImagePieceRenderers(POLY_IMAGES, 'Poly'),
  draco: buildImagePieceRenderers(DRACO_IMAGES, 'Draco'),
  majesty: buildImagePieceRenderers(MAJESTY_IMAGES, 'Majesty'),
  toy_story: buildImagePieceRenderers(TOY_STORY_IMAGES, 'Toy Story')
};

export const PIECE_SET_PREVIEWS: Partial<Record<PieceStyleId, string[]>> = {
  cyber: [cyberWK, cyberWQ, cyberWN, cyberBK, cyberBQ, cyberBN],
  poly: [polyWK, polyWQ, polyWN, polyBK, polyBQ, polyBN],
  draco: [dracoWK, dracoWQ, dracoWN, dracoBK, dracoBQ, dracoBN],
  majesty: [majestyWK, majestyWQ, majestyWN, majestyBK, majestyBQ, majestyBN],
  toy_story: [toyStoryWK, toyStoryWQ, toyStoryWN, toyStoryBK, toyStoryBQ, toyStoryBN]
};

export const PIECE_SET_IMAGES: Partial<Record<PieceStyleId, Record<string, string>>> = {
  cyber: CYBER_IMAGES,
  poly: POLY_IMAGES,
  draco: DRACO_IMAGES,
  majesty: MAJESTY_IMAGES,
  toy_story: TOY_STORY_IMAGES
};
