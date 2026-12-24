import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { Chess } from 'chess.js';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDatabase } from '../electron/db/database';
import {
  computeGameHash,
  extractCanonicalSourceGameUrl,
  normalizeSourceGameUrl,
  splitMultiGamePgn
} from '../electron/db/gameDedup';
import { parsePgnOrFenBulk } from '../electron/import/pgnFen';
import {
  classifyGameForPlayer,
  detectPrimaryPlayer,
  normalizePlayerName,
  resolveEffectivePrimaryPlayer
} from '../shared/playerIdentity';
import { computePlayerStats } from '../shared/playerStats';
import { classifyTimeControl } from '../shared/timeControl';
import type { PositionAnalysisRecord } from '../shared/types';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makePositions(sans: readonly string[]): PositionAnalysisRecord[] {
  const chess = new Chess();
  const out: PositionAnalysisRecord[] = [
    {
      ply: 0,
      fen: chess.fen(),
      moveUci: null,
      bestScore: { cp: 20 },
      bestPv: [],
      secondScore: { cp: 10 }
    }
  ];
  for (const san of sans) {
    const move = chess.move(san);
    const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
    out[out.length - 1]!.bestPv = [uci];
    out.push({
      ply: out.length,
      fen: chess.fen(),
      moveUci: uci,
      bestScore: { cp: 20 },
      bestPv: [],
      secondScore: { cp: 10 }
    });
  }
  return out;
}

describe('Player identity detection & aliases', () => {
  it('normalizes whitespace/case and ignores placeholders and engines', () => {
    expect(normalizePlayerName('  Alex   Rivera  ')).toBe('alex rivera');
    expect(
      detectPrimaryPlayer([
        { white: 'Stockfish 19', black: 'unknown' },
        { white: '?', black: '  Alex   Rivera ' },
        { white: 'Alex Rivera', black: 'OpponentA' },
        { white: 'OpponentB', black: 'ALEX RIVERA' }
      ])
    ).toBe('Alex Rivera');

    // Falls back to auto-detection when configured primary no longer exists
    expect(
      resolveEffectivePrimaryPlayer(
        [{ white: 'Sam', black: 'Pat' }, { white: 'Sam', black: 'Lee' }],
        'GhostPlayer'
      )
    ).toBe('Sam');
  });

  it('classifies wins/losses/draws/unfinished accurately with aliases', () => {
    expect(
      classifyGameForPlayer(
        { white: 'MainUser', black: 'Rival', result: '1-0' },
        'mainuser'
      )
    ).toEqual({ matched: true, color: 'white', result: 'win' });

    expect(
      classifyGameForPlayer(
        { white: 'Rival', black: 'AltHandle', result: '1-0' },
        'MainUser',
        ['althandle']
      )
    ).toEqual({ matched: true, color: 'black', result: 'loss' });

    expect(
      classifyGameForPlayer(
        { white: 'AltHandle', black: 'Rival', result: '1/2-1/2' },
        'MainUser',
        ['althandle']
      )
    ).toEqual({ matched: true, color: 'white', result: 'draw' });

    expect(
      classifyGameForPlayer(
        { white: 'MainUser', black: 'Rival', result: '*' },
        'MainUser'
      )
    ).toEqual({ matched: true, color: 'white', result: 'unfinished' });

    expect(
      classifyGameForPlayer(
        { white: 'Carlsen', black: 'Nakamura', result: '1-0' },
        'MainUser'
      )
    ).toEqual({ matched: false, color: null, result: 'unfinished' });
  });
});

describe('Time control classification', () => {
  it('derives bullet, blitz, rapid, classical from TimeControl and Event headers', () => {
    expect(classifyTimeControl('[TimeControl "60+0"]\n1. e4 e5')).toBe('bullet');
    expect(classifyTimeControl('[TimeControl "180+2"]\n1. e4 e5')).toBe('blitz');
    expect(classifyTimeControl('[TimeControl "600+0"]\n1. e4 e5')).toBe('rapid');
    expect(classifyTimeControl('[TimeControl "1800+0"]\n1. e4 e5')).toBe('classical');
    expect(classifyTimeControl('[TimeControl "1/86400"]\n1. e4 e5')).toBe('classical');
    expect(classifyTimeControl('[Event "Live Blitz"]\n1. e4 e5')).toBe('blitz');
    expect(classifyTimeControl('1. e4 e5')).toBe('unknown');
  });
});

describe('Deduplication & URL canonicalization', () => {
  it('strips query/hash/trailing slash/perspective and rejects generic site names', () => {
    expect(normalizeSourceGameUrl('Chess.com')).toBeNull();
    expect(normalizeSourceGameUrl('https://www.chess.com/')).toBeNull();
    expect(normalizeSourceGameUrl('https://lichess.org/')).toBeNull();
    expect(normalizeSourceGameUrl('https://LICHESS.ORG/AbCd1234/black?foo=1#bar')).toBe(
      'https://lichess.org/AbCd1234'
    );
    expect(normalizeSourceGameUrl('https://www.chess.com/game/live/123456789/?ref=abc')).toBe(
      'https://chess.com/game/live/123456789'
    );
    expect(normalizeSourceGameUrl('https://www.chess.com/game/987654321?tab=review')).toBe(
      'https://chess.com/game/987654321'
    );
    expect(extractCanonicalSourceGameUrl('[Site "Chess.com"]\n1. e4 e5')).toBeNull();
    expect(
      extractCanonicalSourceGameUrl('[Site "https://lichess.org/AbCd1234"]\n1. e4 e5')
    ).toBe('https://lichess.org/AbCd1234');
  });

  it('produces identical game_hash despite comments, [%clk], NAGs, variations, whitespace, header order', () => {
    const pgnA = `[Event "Rated"]
[Site "Chess.com"]
[Date "2026.12.01"]
[White "PlayerOne"]
[Black "PlayerTwo"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0`;

    const pgnB = `[Result "1-0"]
[Black "  playertwo "]
[White "PLAYERONE"]
[Date "2026.12.01"]
[Site "Chess.com"]

1. e4 {[%clk 0:04:59.9] great opening} 1... e5 $1 (1... c5 2. Nf3) 2. Nf3   Nc6
3. Bb5 {[%clk 0:04:55.0]} a6 1-0`;

    const hashA = computeGameHash({
      white: 'PlayerOne',
      black: 'PlayerTwo',
      date: '2026.12.01',
      result: '1-0',
      pgn: pgnA
    });
    const hashB = computeGameHash({
      white: 'PLAYERONE',
      black: '  playertwo ',
      date: '2026.12.01',
      result: '1-0',
      pgn: pgnB
    });
    expect(hashA).toBe(hashB);
  });

  it('splits multi-game PGN and skips duplicates against DB and within same batch while keeping distinct Chess.com games', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crp-dedup-'));
    tempDirs.push(dir);
    const db = new AppDatabase(dir);

    try {
      const multi = `[Site "Chess.com"]
[Date "2026.12.01"]
[White "Alpha"]
[Black "Beta"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 1-0

[Date "2026.12.01"]
[Site "Chess.com"]
[White "alpha"]
[Black "beta"]
[Result "1-0"]

1. e4 {[%clk 0:03:00]} e5 $2 2. Nf3 (2. Bc4) Nc6 1-0

[Site "Chess.com"]
[Date "2026.12.01"]
[White "Alpha"]
[Black "Gamma"]
[Result "0-1"]

1. d4 d5 2. c4 e6 0-1`;

      expect(splitMultiGamePgn(multi)).toHaveLength(3);
      const parsed = parsePgnOrFenBulk(multi);
      expect(parsed.kind).toBe('pgn');
      if (parsed.kind !== 'pgn') return;

      const res1 = db.importGames(parsed.games);
      expect(res1.importedCount).toBe(2);
      expect(res1.skippedDuplicateCount).toBe(1);
      expect(res1.importedGameIds).toHaveLength(2);

      // Save a review on the first game and confirm re-importing does NOT overwrite/reset it
      const firstId = res1.importedGameIds[0]!;
      db.saveReview({
        gameId: firstId,
        game: parsed.games[0]!,
        engine: 'Stockfish 19',
        nodes: 120_000,
        positions: makePositions(['e4', 'e5', 'Nf3', 'Nc6'])
      });
      expect(db.getGameById(firstId)?.reviewStatus).toBe('complete');

      // Re-import the exact same batch -> all skipped, saved review untouched
      const res2 = db.importGames(parsed.games);
      expect(res2.importedCount).toBe(0);
      expect(res2.skippedDuplicateCount).toBe(3);
      expect(res2.importedGameIds).toHaveLength(0);
      expect(db.getGameById(firstId)?.reviewStatus).toBe('complete');
      expect(db.listLibraryGames()).toHaveLength(2);
    } finally {
      db.close();
    }
  });
});

describe('V1 -> V3 migration with pre-existing duplicates', () => {
  it('backfills game_hash, source_game_url, and review_status without crashing or deleting data', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crp-v1-mig-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'chess-review.db');

    // Create a legacy v1 database containing duplicate games (different source_id)
    const raw = new Database(dbPath);
    raw.exec(`
      CREATE TABLE games (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source TEXT NOT NULL,
        source_id TEXT NOT NULL,
        pgn TEXT NOT NULL,
        white TEXT NOT NULL DEFAULT 'White',
        black TEXT NOT NULL DEFAULT 'Black',
        result TEXT NOT NULL DEFAULT '*',
        eco TEXT NOT NULL DEFAULT '',
        opening TEXT NOT NULL DEFAULT '',
        played_at TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(source, source_id)
      );
      CREATE TABLE reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
        engine TEXT NOT NULL,
        nodes INTEGER NOT NULL,
        classifier_version INTEGER NOT NULL,
        white_acc REAL NOT NULL,
        black_acc REAL NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE positions (
        review_id INTEGER NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
        ply INTEGER NOT NULL,
        fen TEXT NOT NULL,
        move_uci TEXT,
        best_score TEXT NOT NULL,
        best_pv TEXT NOT NULL,
        second_score TEXT,
        class TEXT,
        accuracy REAL,
        PRIMARY KEY (review_id, ply)
      );
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      INSERT INTO games (source, source_id, pgn, white, black, result, played_at)
      VALUES
        ('paste', 'a', '[Site "https://lichess.org/Dup12345"]\n[Date "2026.10.01"]\n[White "Hero"]\n[Black "Villain"]\n[Result "1-0"]\n\n1. e4 e5 1-0', 'Hero', 'Villain', '1-0', '2026.10.01'),
        ('pgn', 'b', '[Site "https://lichess.org/Dup12345"]\n[Date "2026.10.01"]\n[White "Hero"]\n[Black "Villain"]\n[Result "1-0"]\n\n1. e4 e5 1-0', 'Hero', 'Villain', '1-0', '2026.10.01');
      INSERT INTO reviews (game_id, engine, nodes, classifier_version, white_acc, black_acc)
      VALUES (1, 'Stockfish 19', 250000, 4, 92.5, 80.0);
      PRAGMA user_version = 1;
    `);
    raw.close();

    const migrated = new AppDatabase(dir);
    try {
      expect(migrated.getUserVersion()).toBe(3);
      expect(migrated.getPreExistingDuplicateCount()).toBe(1);
      // Zero data silently deleted
      const games = migrated.listLibraryGames();
      expect(games).toHaveLength(2);
      const g1 = migrated.getGameById(1)!;
      const g2 = migrated.getGameById(2)!;
      expect(g1.reviewStatus).toBe('complete');
      expect(g1.reviewDepth).toBe(250_000);
      expect(g1.sourceGameUrl).toBe('https://lichess.org/Dup12345');
      expect(g2.reviewStatus).toBe('pending');
      expect(g2.gameHash).toBe(g1.gameHash);
    } finally {
      migrated.close();
    }
  });
});

describe('Player stats isolation (no opponent moves or non-matching games)', () => {
  it('excludes opponent moves and unrelated study games from player stats', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crp-stats-'));
    tempDirs.push(dir);
    const db = new AppDatabase(dir);

    try {
      const heroGame = db.upsertGame({
        source: 'pgn',
        sourceId: 'hero-1',
        pgn: '[Date "2026.12.10"]\n[TimeControl "180+2"]\n[White "Hero"]\n[Black "Opp"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 1-0',
        white: 'Hero',
        black: 'Opp',
        result: '1-0',
        eco: 'C44',
        opening: "King's Knight Opening",
        playedAt: '2026.12.10'
      });
      const studyGame = db.upsertGame({
        source: 'pgn',
        sourceId: 'study-1',
        pgn: '[Date "2026.12.10"]\n[White "GrandmasterA"]\n[Black "GrandmasterB"]\n[Result "0-1"]\n\n1. d4 d5 2. c4 e6 0-1',
        white: 'GrandmasterA',
        black: 'GrandmasterB',
        result: '0-1',
        eco: 'D30',
        opening: "Queen's Gambit Declined",
        playedAt: '2026.12.10'
      });

      db.saveReview({
        gameId: heroGame.id,
        game: { ...heroGame },
        engine: 'Stockfish 19',
        nodes: 120_000,
        positions: makePositions(['e4', 'e5', 'Nf3', 'Nc6'])
      });
      db.saveReview({
        gameId: studyGame.id,
        game: { ...studyGame },
        engine: 'Stockfish 19',
        nodes: 120_000,
        positions: makePositions(['d4', 'd5', 'c4', 'e6'])
      });

      const stats = computePlayerStats(
        db.listLibraryGames(),
        db.getReviewedGamesForStats(),
        {
          player: 'Hero',
          aliases: [],
          timeRange: 'all',
          color: 'all',
          timeControl: 'all'
        }
      );

      expect(stats.totalLibraryGames).toBe(2);
      expect(stats.matchingGamesTotal).toBe(1);
      expect(stats.matchingReviewedGames).toBe(1);
      // 4 plies total -> ONLY White's 2 moves belong to Hero
      expect(stats.reviewedPlayerMoves).toBe(2);
      expect(stats.record.wins).toBe(1);
      expect(stats.record.losses).toBe(0);
      expect(stats.byColor.white.games).toBe(1);
      expect(stats.byColor.black.games).toBe(0);
      expect(stats.openings).toHaveLength(1);
      expect(stats.openings[0]?.eco).toBe('C44');
      expect(stats.openingsByColor.white).toHaveLength(1);
      expect(stats.openingsByColor.black).toHaveLength(0);

      // Verify review lifecycle helpers: orphan reset + retry failed + in-place update
      db.setGameReviewStatus(heroGame.id, 'reviewing');
      expect(db.resetOrphanedReviews()).toBe(1);
      expect(db.getGameById(heroGame.id)?.reviewStatus).toBe('pending');

      db.setGameReviewStatus(heroGame.id, 'error', { error: 'timeout' });
      expect(db.getReviewLifecycleCounts().errorCount).toBe(1);
      expect(db.retryFailedReviews()).toEqual([heroGame.id]);
      expect(db.getGameById(heroGame.id)?.reviewStatus).toBe('pending');

      db.saveReview({
        gameId: heroGame.id,
        game: { ...heroGame },
        engine: 'Stockfish 19',
        nodes: 120_000,
        positions: makePositions(['e4', 'e5', 'Nf3', 'Nc6'])
      });
      expect(db.getGameById(heroGame.id)?.reviewStatus).toBe('complete');
      expect(db.listLibraryGames()).toHaveLength(2);
    } finally {
      db.close();
    }
  });
});
