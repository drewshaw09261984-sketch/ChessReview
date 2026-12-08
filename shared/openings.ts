import openingsRaw from './data/openings.json';

export interface OpeningEntry {
  eco: string;
  name: string;
}

const OPENINGS_MAP: Record<string, string[]> = openingsRaw;

export function fenToEpd(fen: string): string {
  return fen.trim().split(/\s+/).slice(0, 4).join(' ');
}

export function lookupOpeningByFen(fen: string): OpeningEntry | null {
  const epd = fenToEpd(fen);
  const direct = OPENINGS_MAP[epd];
  if (direct && direct[0] !== undefined && direct[1] !== undefined) {
    return { eco: direct[0], name: direct[1] };
  }

  // Fallback if an external FEN included a non-capturable en-passant target square
  const parts = epd.split(' ');
  if (parts.length === 4 && parts[3] !== '-') {
    const noEp = `${parts[0]} ${parts[1]} ${parts[2]} -`;
    const fallback = OPENINGS_MAP[noEp];
    if (fallback && fallback[0] !== undefined && fallback[1] !== undefined) {
      return { eco: fallback[0], name: fallback[1] };
    }
  }

  return null;
}

export function detectGameOpening(fens: readonly string[]): OpeningEntry {
  let deepest: OpeningEntry | null = null;
  const maxPly = Math.min(fens.length - 1, 32);

  for (let ply = 1; ply <= maxPly; ply++) {
    const fen = fens[ply];
    if (!fen) continue;
    const hit = lookupOpeningByFen(fen);
    if (hit) {
      deepest = hit;
    }
  }

  return deepest ?? { eco: '', name: 'Unclassified Opening' };
}
