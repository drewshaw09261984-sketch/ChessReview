import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDatabase } from '../electron/db/database';
import { fetchChessComGames } from '../electron/import/chessCom';
import {
  IMPORT_USER_AGENT,
  ImportNetworkError,
  RATE_LIMIT_WAIT_MS,
  SerializedImportHttpClient
} from '../electron/import/httpClient';
import { fetchLichessGames } from '../electron/import/lichess';
import { parsePgnOrFenPaste } from '../electron/import/pgnFen';
import { filterLibraryGames } from '../src/components/Layout/LibrarySidebar';
import type { LibraryGameItem } from '../shared/types';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Phase 5: PGN/FEN paste, Chess.com, Lichess, rate limiting, and library', () => {
  it('validates PGN and FEN paste with clear errors', () => {
    const pgnRes = parsePgnOrFenPaste('[White "Alice"]\n[Black "Bob"]\n\n1. e4 e5 2. Nf3 Nc6 *');
    expect(pgnRes.kind).toBe('pgn');
    if (pgnRes.kind === 'pgn') {
      expect(pgnRes.game.white).toBe('Alice');
      expect(pgnRes.game.eco).toBe('C44');
    }

    const fenRes = parsePgnOrFenPaste('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3');
    expect(fenRes).toEqual({
      kind: 'fen',
      fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3'
    });

    expect(() => parsePgnOrFenPaste('')).toThrow(/Paste a valid PGN or FEN/);
    expect(() => parsePgnOrFenPaste('[Event "Empty"]\n[Result "*"]')).toThrow(/contains no valid moves/i);
    expect(() => parsePgnOrFenPaste('8/8/8/8/8/8/8/8 w - - 0 1')).toThrow(/missing white king/i);
    expect(() => parsePgnOrFenPaste('1. e4 e5 2. Qxf9')).toThrow(/Invalid PGN/);
  });

  it('serializes requests with descriptive User-Agent, waits 60s on HTTP 429, and reports offline clearly', async () => {
    let activeRequests = 0;
    let maxConcurrent = 0;
    const userAgents: string[] = [];
    const sleepCalls: number[] = [];
    let calls = 0;

    const client = new SerializedImportHttpClient({
      fetchFn: async (_url, init) => {
        activeRequests++;
        maxConcurrent = Math.max(maxConcurrent, activeRequests);
        const headers = init?.headers as Record<string, string> | undefined;
        userAgents.push(headers?.['User-Agent'] ?? '');
        await new Promise((r) => setTimeout(r, 15));
        activeRequests--;
        calls++;
        if (calls === 1) {
          return new Response('Too Many Requests', { status: 429, statusText: 'Too Many Requests' });
        }
        return new Response('{"ok":true}', { status: 200 });
      },
      sleepFn: async (ms) => {
        sleepCalls.push(ms);
      }
    });

    const [r1, r2] = await Promise.all([
      client.getText('https://api.example.com/1'),
      client.getText('https://api.example.com/2')
    ]);

    expect(r1).toBe('{"ok":true}');
    expect(r2).toBe('{"ok":true}');
    expect(maxConcurrent).toBe(1);
    expect(userAgents.every((ua) => ua === IMPORT_USER_AGENT)).toBe(true);
    expect(sleepCalls).toEqual([RATE_LIMIT_WAIT_MS]);

    // Offline simulation
    const offlineClient = new SerializedImportHttpClient({
      fetchFn: async () => {
        throw new TypeError('fetch failed: getaddrinfo ENOTFOUND api.chess.com');
      }
    });

    await expect(offlineClient.getText('https://api.chess.com/pub/player/x/games/archives')).rejects.toMatchObject({
      name: 'ImportNetworkError',
      code: 'offline'
    });
    try {
      await offlineClient.getText('https://api.chess.com/pub/player/x/games/archives');
    } catch (err) {
      expect(err).toBeInstanceOf(ImportNetworkError);
      expect((err as Error).message).toContain('internet connection');
    }
  });

  it('imports from Chess.com and Lichess into SQLite without duplicates on re-import', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crp-import-db-'));
    tempDirs.push(dir);

    const chessComArchives = JSON.stringify({
      archives: ['https://api.chess.com/pub/player/hikaru/games/2026/12']
    });
    const chessComMonth = JSON.stringify({
      games: [
        {
          uuid: 'cc-101',
          rules: 'chess',
          end_time: 1796600000,
          white: { username: 'Hikaru', result: 'win' },
          black: { username: 'Opponent1', result: 'checkmated' },
          pgn: '[Event "Live Chess"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0'
        },
        {
          uuid: 'cc-960',
          rules: 'chess960',
          pgn: '1. e4 e5 *'
        }
      ]
    });

    const lichessNdjson = [
      JSON.stringify({
        id: 'li-202',
        variant: 'standard',
        createdAt: 1796600000000,
        winner: 'black',
        status: 'mate',
        opening: { eco: 'C50', name: 'Italian Game' },
        players: {
          white: { user: { name: 'PlayerW' } },
          black: { user: { name: 'DrNykterstein' } }
        },
        pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 0-1'
      })
    ].join('\n');

    const mockClient = new SerializedImportHttpClient({
      fetchFn: async (url) => {
        if (url.endsWith('/archives')) return new Response(chessComArchives, { status: 200 });
        if (url.endsWith('/2026/12')) return new Response(chessComMonth, { status: 200 });
        if (url.includes('lichess.org/api/games/user/')) return new Response(lichessNdjson, { status: 200 });
        return new Response('Not found', { status: 404 });
      }
    });

    const ccGames = await fetchChessComGames(mockClient, 'hikaru', 10);
    const liGames = await fetchLichessGames(mockClient, 'DrNykterstein', 10);
    expect(ccGames).toHaveLength(1);
    expect(ccGames[0]?.source).toBe('chesscom');
    expect(ccGames[0]?.eco).toBe('C70');
    expect(liGames).toHaveLength(1);
    expect(liGames[0]?.source).toBe('lichess');
    expect(liGames[0]?.eco).toBe('C50');

    const db = new AppDatabase(dir);
    const first = db.importGames([...ccGames, ...liGames]);
    expect(first.inserted).toBe(2);
    expect(first.updated).toBe(0);

    // Re-importing the same games produces zero duplicates
    const second = db.importGames([...ccGames, ...liGames]);
    expect(second.inserted).toBe(0);
    expect(second.updated).toBe(2);
    expect(db.listLibraryGames()).toHaveLength(2);
    db.close();
  });

  it('filters library games by player and opening', () => {
    const items: LibraryGameItem[] = [
      {
        id: 1,
        source: 'chesscom',
        sourceId: '1',
        white: 'Hikaru',
        black: 'Fabiano',
        result: '1-0',
        eco: 'C60',
        opening: 'Ruy Lopez',
        playedAt: '2026-12-01',
        latestReviewId: 1,
        whiteAcc: 92.4,
        blackAcc: 88.1,
        whiteEloEstimate: 2294,
        blackEloEstimate: 2065,
        reviewStatus: 'complete',
        reviewDepth: 250_000,
        reviewedAt: '2026-12-01',
        reviewError: null,
        sourceGameUrl: null,
        timeControl: 'blitz'
      },
      {
        id: 2,
        source: 'lichess',
        sourceId: '2',
        white: 'Alice',
        black: 'Bob',
        result: '0-1',
        eco: 'B20',
        opening: 'Sicilian Defense',
        playedAt: '2026-12-02',
        latestReviewId: null,
        whiteAcc: null,
        blackAcc: null,
        whiteEloEstimate: null,
        blackEloEstimate: null,
        reviewStatus: 'pending',
        reviewDepth: 0,
        reviewedAt: null,
        reviewError: null,
        sourceGameUrl: null,
        timeControl: 'rapid'
      }
    ];

    expect(filterLibraryGames(items, 'hikaru')).toHaveLength(1);
    expect(filterLibraryGames(items, 'sicilian')).toHaveLength(1);
    expect(filterLibraryGames(items, 'C60')).toHaveLength(1);
    expect(filterLibraryGames(items, '')).toHaveLength(2);
  });
});
