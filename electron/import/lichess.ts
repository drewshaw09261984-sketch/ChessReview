import { Chess } from 'chess.js';
import type { UpsertGameInput } from '../db/database';
import type { SerializedImportHttpClient } from './httpClient';
import { extractOpeningFromPgn } from './pgnFen';

interface LichessPlayer {
  user?: { name?: unknown; id?: unknown };
}

interface LichessGameJson {
  id?: unknown;
  variant?: unknown;
  createdAt?: unknown;
  winner?: unknown;
  status?: unknown;
  pgn?: unknown;
  opening?: { eco?: unknown; name?: unknown };
  players?: {
    white?: LichessPlayer;
    black?: LichessPlayer;
  };
}

const USERNAME_RE = /^[a-zA-Z0-9_-]{1,50}$/;

function resolveResult(g: LichessGameJson): string {
  if (g.winner === 'white') return '1-0';
  if (g.winner === 'black') return '0-1';
  if (g.status === 'draw' || g.status === 'stalemate') return '1/2-1/2';
  return '*';
}

export async function fetchLichessGames(
  client: SerializedImportHttpClient,
  username: string,
  limit: number = 20
): Promise<UpsertGameInput[]> {
  const cleanUser = username.trim();
  if (!USERNAME_RE.test(cleanUser)) {
    throw new Error('Invalid Lichess username.');
  }

  const maxGames = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 0;
  const maxParam = maxGames > 0 ? `max=${maxGames}&` : '';
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(cleanUser)}?${maxParam}pgnInJson=true&clocks=false&evals=false&opening=true`;
  const ndjson = await client.getText(url, 'application/x-ndjson');

  const lines = ndjson.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const collected: UpsertGameInput[] = [];

  for (const line of lines) {
    let parsed: LichessGameJson;
    try {
      parsed = JSON.parse(line) as LichessGameJson;
    } catch {
      continue;
    }

    if (parsed.variant && parsed.variant !== 'standard') continue;
    if (typeof parsed.id !== 'string' || !parsed.id) continue;
    if (typeof parsed.pgn !== 'string' || parsed.pgn.trim().length === 0) continue;

    try {
      const testChess = new Chess();
      testChess.loadPgn(parsed.pgn);
      if (testChess.history().length === 0) continue;
    } catch {
      continue;
    }

    const white =
      typeof parsed.players?.white?.user?.name === 'string'
        ? parsed.players.white.user.name
        : typeof parsed.players?.white?.user?.id === 'string'
          ? parsed.players.white.user.id
          : 'White';
    const black =
      typeof parsed.players?.black?.user?.name === 'string'
        ? parsed.players.black.user.name
        : typeof parsed.players?.black?.user?.id === 'string'
          ? parsed.players.black.user.id
          : 'Black';

    const playedAt =
      typeof parsed.createdAt === 'number'
        ? new Date(parsed.createdAt).toISOString().slice(0, 10)
        : '';

    const localOpening = extractOpeningFromPgn(parsed.pgn);
    const eco =
      typeof parsed.opening?.eco === 'string' && parsed.opening.eco
        ? parsed.opening.eco
        : localOpening.eco;
    const opening =
      typeof parsed.opening?.name === 'string' && parsed.opening.name
        ? parsed.opening.name
        : localOpening.opening;

    collected.push({
      source: 'lichess',
      sourceId: parsed.id,
      pgn: parsed.pgn.trim(),
      white,
      black,
      result: resolveResult(parsed),
      eco,
      opening,
      playedAt,
      sourceGameUrl: `https://lichess.org/${parsed.id}`
    });
  }

  return collected;
}
