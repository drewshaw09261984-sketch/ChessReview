import { useEffect, useState } from 'react';
import type { PieceRenderObject } from 'react-chessboard';
import type { PieceStyleId } from '../../shared/types';

export type PieceCode =
  | 'bB'
  | 'bK'
  | 'bN'
  | 'bP'
  | 'bQ'
  | 'bR'
  | 'wB'
  | 'wK'
  | 'wN'
  | 'wP'
  | 'wQ'
  | 'wR';

type PieceImageMap = Partial<Record<PieceCode, string>>;

interface LoadedPieceSet {
  renderers: PieceRenderObject;
  images: PieceImageMap;
}

const SET_LABELS: Partial<Record<PieceStyleId, string>> = {
  blingin: 'Blingin',
  catholic: 'Catholic',
  ceramics: 'Ceramics',
  cyber: 'Cyber',
  draco: 'Draco',
  filagree: 'Filagree',
  geared: 'Geared',
  glitchy: 'Glitchy',
  majesty: 'Majesty',
  origami: 'Origami',
  pixeled: 'Pixeled',
  play_doh: 'Play-Doh!',
  poly: 'Poly',
  seashore: 'Seashore',
  spiked: 'Spiked',
  steam: 'Steam',
  stenciled: 'Stenciled',
  toy_story: 'Toy Story'
};

const PREVIEW_CODES: readonly PieceCode[] = ['wK', 'wQ', 'wN', 'bK', 'bQ', 'bN'];

const GLOB_LOADERS = import.meta.glob<string>('./*/*.webp', { import: 'default' });

const SET_PIECE_LOADERS: Partial<
  Record<PieceStyleId, Partial<Record<PieceCode, () => Promise<string>>>>
> = {};

const PIECE_FILE_RE = /^\.\/([^/]+)\/.*-([bw])-([bknpqr])\.webp$/i;

for (const [relPath, loader] of Object.entries(GLOB_LOADERS)) {
  const match = PIECE_FILE_RE.exec(relPath);
  if (!match) continue;
  const setDir = match[1]!;
  if (setDir === 'hud' || setDir === 'mecha') continue;
  const color = match[2]!.toLowerCase();
  const piece = match[3]!.toUpperCase();
  const code = `${color}${piece}` as PieceCode;
  const styleId = setDir as PieceStyleId;
  let bucket = SET_PIECE_LOADERS[styleId];
  if (!bucket) {
    bucket = {};
    SET_PIECE_LOADERS[styleId] = bucket;
  }
  bucket[code] = loader;
}

const loadedSetCache = new Map<PieceStyleId, LoadedPieceSet>();
const pendingSetPromises = new Map<PieceStyleId, Promise<LoadedPieceSet | null>>();

/**
 * Per-set visual scale multipliers applied at render time so mismatched piece
 * artwork aligns cleanly without editing the source WebP files.
 */
const PIECE_SCALE_OVERRIDES: Partial<Record<PieceStyleId, Partial<Record<PieceCode, number>>>> = {
  stenciled: {
    wP: 0.865, // Match wP visible height (312px) to bP (270px)
    bN: 0.84,
    wN: 0.79, // Match wN (297px) to scaled bN
    bR: 0.83,
    wR: 0.79 // Match wR (291px) to scaled bR
  }
};

function buildImagePieceRenderers(
  styleId: PieceStyleId,
  images: PieceImageMap,
  labelPrefix: string,
  pixelated: boolean
): PieceRenderObject {
  const renderers: PieceRenderObject = {};
  const scaleOverrides = PIECE_SCALE_OVERRIDES[styleId];
  for (const [pieceCode, src] of Object.entries(images)) {
    if (!src) continue;
    const scale = scaleOverrides?.[pieceCode as PieceCode];
    const imgStyle =
      pixelated || scale !== undefined
        ? {
            ...(pixelated ? { imageRendering: 'pixelated' as const } : {}),
            ...(scale !== undefined ? { transform: `scale(${scale})` } : {})
          }
        : undefined;
    renderers[pieceCode] = () => (
      <div className="flex h-full w-full items-center justify-center p-[4%]">
        <img
          src={src}
          alt={`${labelPrefix} ${pieceCode}`}
          className="h-full w-full select-none object-contain"
          style={imgStyle}
          draggable={false}
        />
      </div>
    );
  }
  return renderers;
}

export function loadPieceSet(styleId: PieceStyleId): Promise<LoadedPieceSet | null> {
  const cached = loadedSetCache.get(styleId);
  if (cached) return Promise.resolve(cached);

  const loaders = SET_PIECE_LOADERS[styleId];
  if (!loaders) return Promise.resolve(null);

  const existing = pendingSetPromises.get(styleId);
  if (existing) return existing;

  const entries = Object.entries(loaders) as Array<[PieceCode, () => Promise<string>]>;
  const promise = Promise.all(
    entries.map(async ([code, load]) => [code, await load()] as const)
  )
    .then((resolved) => {
      const images: PieceImageMap = {};
      for (const [code, src] of resolved) {
        images[code] = src;
      }
      const label = SET_LABELS[styleId] ?? styleId;
      const loaded: LoadedPieceSet = {
        images,
        renderers: buildImagePieceRenderers(styleId, images, label, styleId === 'pixeled')
      };
      loadedSetCache.set(styleId, loaded);
      pendingSetPromises.delete(styleId);
      return loaded;
    })
    .catch(() => {
      pendingSetPromises.delete(styleId);
      return null;
    });

  pendingSetPromises.set(styleId, promise);
  return promise;
}

export function usePieceSet(styleId: PieceStyleId): LoadedPieceSet | null {
  const [loaded, setLoaded] = useState<LoadedPieceSet | null>(
    () => loadedSetCache.get(styleId) ?? null
  );

  useEffect(() => {
    const cached = loadedSetCache.get(styleId) ?? null;
    if (!SET_PIECE_LOADERS[styleId]) {
      setLoaded(null);
      return;
    }
    if (cached) {
      setLoaded(cached);
      return;
    }

    let cancelled = false;
    void loadPieceSet(styleId).then((res) => {
      if (!cancelled) setLoaded(res);
    });
    return () => {
      cancelled = true;
    };
  }, [styleId]);

  return loadedSetCache.get(styleId) ?? (SET_PIECE_LOADERS[styleId] ? loaded : null);
}

const previewCache = new Map<PieceStyleId, string[]>();

export function usePieceSetPreviews(): Partial<Record<PieceStyleId, string[]>> {
  const [previews, setPreviews] = useState<Partial<Record<PieceStyleId, string[]>>>(() =>
    Object.fromEntries(previewCache.entries())
  );

  useEffect(() => {
    let cancelled = false;
    const styleIds = Object.keys(SET_PIECE_LOADERS) as PieceStyleId[];
    const missing = styleIds.filter((id) => !previewCache.has(id));
    if (missing.length === 0) return;

    void Promise.all(
      missing.map(async (id) => {
        const loaders = SET_PIECE_LOADERS[id];
        if (!loaders) return null;
        const srcs = await Promise.all(
          PREVIEW_CODES.map((code) => loaders[code]?.() ?? Promise.resolve(''))
        );
        const filtered = srcs.filter((s) => s.length > 0);
        previewCache.set(id, filtered);
        return [id, filtered] as const;
      })
    ).then((entries) => {
      if (cancelled) return;
      const next: Partial<Record<PieceStyleId, string[]>> = {
        ...Object.fromEntries(previewCache.entries())
      };
      for (const entry of entries) {
        if (entry) next[entry[0]] = entry[1];
      }
      setPreviews(next);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return previews;
}
