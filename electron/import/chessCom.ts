import { Chess } from 'chess.js';
import type { UpsertGameInput } from '../db/database';
import type { SerializedImportHttpClient } from './httpClient';
import { detectOpeningFromHistory } from './pgnFen';

interface ChessComArchivesResponse {
  archives?: unknown;
}

interface ChessComGame {
  url?: unknown;
  uuid?: unknown;
  pgn?: unknown;
  rules?: unknown;
  end_time?: unknown;
  white?: { username?: unknown; result?: unknown };
  black?: { username?: unknown; result?: unknown };
}

interface ChessComMonthlyResponse {
  games?: unknown;
}

const USERNAME_RE = /^[a-zA-Z0-9_-]{1,50}$/;

function parseResultFromPgnOrPlayers(pgn: string, game: ChessComGame): string {
  const m = /\[Result\s+"([^"]+)"\]/.exec(pgn);
  if (m?.[1]) return m[1];
  if (game.white?.result === 'win') return '1-0';
  if (game.black?.result === 'win') return '0-1';
  return '1/2-1/2';
}

export async function fetchChessComGames(
  client: SerializedImportHttpClient,
  username: string,
  limit: number = 20
): Promise<UpsertGameInput[]> {
  const cleanUser = username.trim();
  if (!USERNAME_RE.test(cleanUser)) {
    throw new Error('Invalid Chess.com username.');
  }

  const maxGames = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : Number.POSITIVE_INFINITY;
  const archivesUrl = `https://api.chess.com/pub/player/${encodeURIComponent(cleanUser.toLowerCase())}/games/archives`;
  const archivesRaw = await client.getText(archivesUrl);
  const archivesParsed = JSON.parse(archivesRaw) as ChessComArchivesResponse;

  const archives = Array.isArray(archivesParsed.archives)
    ? archivesParsed.archives.filter((u): u is string => typeof u === 'string')
    : [];

  if (archives.length === 0) {
    return [];
  }

  const collected: UpsertGameInput[] = [];

  // Walk newest monthly archives first until we reach maxGames
  for (let i = archives.length - 1; i >= 0 && collected.length < maxGames; i--) {
    const archiveUrl = archives[i]!;
    if (!archiveUrl.startsWith('https://api.chess.com/pub/player/')) continue;
    const monthRaw = await client.getText(archiveUrl);
    const monthParsed = JSON.parse(monthRaw) as ChessComMonthlyResponse;
    const games = Array.isArray(monthParsed.games) ? (monthParsed.games as ChessComGame[]) : [];

    for (let j = games.length - 1; j >= 0 && collected.length < maxGames; j--) {
      const g = games[j];
      if (!g || (g.rules && g.rules !== 'chess')) continue;
      if (typeof g.pgn !== 'string' || g.pgn.trim().length === 0) continue;

      let testChess: Chess;
      let history: ReturnType<Chess['history']> = [];
      let verboseHistory: Array<{ san: string }> = [];
      let headers: Record<string, string | undefined> = {};
      try {
        testChess = new Chess();
        testChess.loadPgn(g.pgn);
        verboseHistory = testChess.history({ verbose: true });
        if (verboseHistory.length === 0) continue;
        history = verboseHistory.map((m) => m.san);
        headers = testChess.getHeaders();
      } catch {
        continue;
      }

      const sourceId =
        typeof g.uuid === 'string' && g.uuid
          ? g.uuid
          : typeof g.url === 'string' && g.url
            ? g.url
            : `${archiveUrl}#${j}`;

      const white = typeof g.white?.username === 'string' ? g.white.username : 'White';
      const black = typeof g.black?.username === 'string' ? g.black.username : 'Black';
      const playedAt =
        typeof g.end_time === 'number'
          ? new Date(g.end_time * 1000).toISOString().slice(0, 10)
          : '';

      const startFen =
        typeof headers.FEN === 'string' && headers.FEN.trim().length > 0
          ? headers.FEN.trim()
          : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
      const { eco, opening } = detectOpeningFromHistory(startFen, verboseHistory, headers);

      collected.push({
        source: 'chesscom',
        sourceId,
        pgn: g.pgn.trim(),
        white,
        black,
        result: parseResultFromPgnOrPlayers(g.pgn, g),
        eco,
        opening,
        playedAt,
        sourceGameUrl: typeof g.url === 'string' ? g.url : null,
        canonicalMovetext: history.join(' ')
      });
    }
  }

  return collected;
}
