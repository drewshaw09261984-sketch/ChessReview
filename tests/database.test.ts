import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { Chess } from 'chess.js';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDatabase } from '../electron/db/database';
import type { PositionAnalysisRecord } from '../shared/types';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeReviewPositions(): PositionAnalysisRecord[] {
  const chess = new Chess();
  const positions: PositionAnalysisRecord[] = [
    {
      ply: 0,
      fen: chess.fen(),
      moveUci: null,
      bestScore: { cp: 0 },
      bestPv: [],
      secondScore: { cp: 0 }
    }
  ];
  const moves = [
    'e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7',
    'Re1', 'b5', 'Bb3', 'd6', 'c3', 'O-O', 'h3', 'Nb8', 'd4', 'Nbd7'
  ];

  for (const san of moves) {
    const move = chess.move(san);
    const moveUci = `${move.from}${move.to}${move.promotion ?? ''}`;
    positions[positions.length - 1]!.bestPv = [moveUci];
    positions.push({
      ply: positions.length,
      fen: chess.fen(),
      moveUci,
      bestScore: { cp: 0 },
      bestPv: [],
      secondScore: { cp: 0 }
    });
  }

  return positions;
}

describe('AppDatabase migrations, persistence across restart, and re-grading', () => {
  it('migrates via PRAGMA user_version = 3 with WAL + foreign keys and survives restart', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crp-appdb-'));
    tempDirs.push(dir);

    const chess = new Chess();
    const f0 = chess.fen();
    chess.move('e4');
    const f1 = chess.fen();
    chess.move('e5');
    const f2 = chess.fen();

    const positions: PositionAnalysisRecord[] = [
      { ply: 0, fen: f0, moveUci: null, bestScore: { cp: 25 }, bestPv: ['e2e4'], secondScore: { cp: 20 } },
      { ply: 1, fen: f1, moveUci: 'e2e4', bestScore: { cp: 22 }, bestPv: ['e7e5'], secondScore: { cp: 15 } },
      { ply: 2, fen: f2, moveUci: 'e7e5', bestScore: { cp: 28 }, bestPv: ['g1f3'], secondScore: { cp: 12 } }
    ];

    const db1 = new AppDatabase(dir);
    let saved: ReturnType<AppDatabase['saveReview']>;
    try {
      const health = db1.runHealthCheck();
      expect(health.ok).toBe(true);
      expect(health.journalMode).toBe('wal');
      expect(health.userVersion).toBe(3);

      saved = db1.saveReview({
        game: {
          source: 'manual',
          sourceId: 'game-1',
          pgn: '1. e4 e5',
          white: 'Alice',
          black: 'Bob',
          result: '*',
          eco: '',
          opening: '',
          playedAt: '2026-12-07'
        },
        engine: 'Stockfish 19',
        nodes: 250_000,
        positions
      });
      expect(saved.positions).toHaveLength(3);
      expect(saved.positions[1]?.classification).toBe('book');
      expect(saved.game.eco).toBe('C20');
      expect(saved.summary.opening).toContain("King's Pawn");
    } finally {
      db1.close();
    }

    // Reopen fresh instance (simulates app restart)
    const db2 = new AppDatabase(dir);
    try {
      expect(db2.getUserVersion()).toBe(3);
      const list = db2.listReviews();
      expect(list).toHaveLength(1);
      expect(list[0]?.id).toBe(saved.id);

      const reloaded = db2.getReviewById(saved.id)!;
      expect(reloaded.game.white).toBe('Alice');
      expect(reloaded.positions).toHaveLength(3);
      expect(reloaded.positions[1]?.classification).toBe('book');
      expect(reloaded.positions[2]?.bestScore).toEqual({ cp: 28 });

      // Regrade from stored raw scores without re-analysis
      const regraded = db2.regradeReview(saved.id)!;
      expect(regraded.whiteAcc).toBeCloseTo(saved.whiteAcc, 5);
      expect(regraded.positions[1]?.classification).toBe('book');

      const rawDb = new Database(db2.getPath());
      rawDb
        .prepare('UPDATE reviews SET classifier_version = 3 WHERE id = ?')
        .run(saved.id);
      rawDb
        .prepare("UPDATE positions SET class = 'tricky' WHERE review_id = ? AND ply = 1")
        .run(saved.id);
      rawDb.close();
      const autoRegraded = db2.getReviewById(saved.id)!;
      expect(autoRegraded.classifierVersion).toBe(4);
      expect(autoRegraded.positions[1]?.classification).toBe('book');

      expect(db2.deleteGame(saved.gameId)).toBe(true);
      expect(db2.deleteGame(saved.gameId)).toBe(false);
      expect(db2.listLibraryGames()).toHaveLength(0);
      expect(db2.listReviews()).toHaveLength(0);
      expect(db2.getReviewById(saved.id)).toBeNull();
    } finally {
      db2.close();
    }
  });

  it('saves a review to an existing game without changing metadata or library order', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crp-existing-review-'));
    tempDirs.push(dir);

    const db = new AppDatabase(dir);
    try {
      const original = db.upsertGame({
        source: 'CHESSCOM',
        sourceId: 'original-123',
        pgn: '[WhiteElo "1800"]\n[BlackElo "1600"]\n\n1. e4 e5',
        white: 'Original White',
        black: 'Original Black',
        result: '1-0',
        eco: 'B10',
        opening: 'Original opening',
        playedAt: '2026-11-03'
      });
      const other = db.upsertGame({
        source: 'lichess',
        sourceId: 'other-456',
        pgn: 'another game pgn',
        white: 'Other White',
        black: 'Other Black',
        result: '0-1',
        eco: 'C20',
        opening: 'Other opening',
        playedAt: '2026-11-04'
      });
      const orderBeforeReview = db.listLibraryGames().map((game) => game.id);

      const saved = db.saveReview({
        gameId: original.id,
        game: {
          source: 'paste',
          sourceId: 'should-not-be-inserted',
          pgn: 'review-generated pgn',
          white: 'Changed White',
          black: 'Changed Black',
          result: '*',
          eco: '',
          opening: '',
          playedAt: ''
        },
        engine: 'Stockfish 19',
        nodes: 250_000,
        positions: makeReviewPositions()
      });

      expect(saved.game).toMatchObject({
        id: original.id,
        source: 'CHESSCOM',
        sourceId: 'original-123',
        pgn: '[WhiteElo "1800"]\n[BlackElo "1600"]\n\n1. e4 e5',
        white: 'Original White',
        black: 'Original Black',
        result: '1-0',
        eco: 'B10',
        opening: 'Original opening',
        playedAt: '2026-11-03'
      });
      expect(saved.positions).toHaveLength(21);
      expect(saved.summary.white.eloEstimate).toBe(2205);
      expect(saved.summary.black.eloEstimate).toBe(2095);

      const reviewedGames = db.listLibraryGames();
      expect(reviewedGames).toHaveLength(2);
      expect(reviewedGames.map((game) => game.id)).toEqual(orderBeforeReview);
      expect(reviewedGames[1]).toMatchObject({
        id: original.id,
        source: 'CHESSCOM',
        result: '1-0',
        playedAt: '2026-11-03',
        latestReviewId: saved.id,
        whiteAcc: saved.whiteAcc,
        blackAcc: saved.blackAcc,
        whiteEloEstimate: 2205,
        blackEloEstimate: 2095
      });
      expect(reviewedGames[1]?.whiteEloEstimate).not.toBeNull();
      expect(reviewedGames[1]?.blackEloEstimate).not.toBeNull();
      expect(db.regradeReview(saved.id)?.summary.white.eloEstimate).toBe(2205);

      expect(() =>
        db.saveReview({
          gameId: original.id + 999,
          game: {
            source: 'paste',
            sourceId: 'invalid-game-id',
            pgn: 'invalid game',
            white: 'White',
            black: 'Black',
            result: '*',
            eco: '',
            opening: '',
            playedAt: ''
          },
          engine: 'Stockfish 19',
          nodes: 250_000,
          positions: makeReviewPositions()
        })
      ).toThrow(`Cannot save review: game ${original.id + 999} was not found.`);
      expect(db.listLibraryGames()).toHaveLength(2);

      const pasted = db.saveReview({
        game: {
          source: 'paste',
          sourceId: 'fresh-paste-789',
          pgn: '1. e4 e5',
          white: 'New White',
          black: 'New Black',
          result: '*',
          eco: '',
          opening: '',
          playedAt: ''
        },
        engine: 'Stockfish 19',
        nodes: 250_000,
        positions: makeReviewPositions()
      });
      expect(pasted.game.source).toBe('paste');
      expect(db.listLibraryGames().map((game) => game.id)).toEqual([
        pasted.gameId,
        ...orderBeforeReview
      ]);
      expect(db.listLibraryGames()).toHaveLength(3);
    } finally {
      db.close();
    }
  });

  it('migrates v2 database to v3, backfills columns, and rebuilds missing summary_json cleanly', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crp-v2-to-v3-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'chess-review.db');

    const positions = makeReviewPositions();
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
        game_hash TEXT,
        source_game_url TEXT,
        review_status TEXT NOT NULL DEFAULT 'pending',
        review_depth INTEGER NOT NULL DEFAULT 0,
        reviewed_at TEXT,
        review_error TEXT,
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
      INSERT INTO games (source, source_id, pgn, white, black, result, played_at, review_status, review_depth)
      VALUES (
        'paste',
        'v2-game',
        '[WhiteElo "1750"]\n[BlackElo "1680"]\n[TimeControl "300+3"]\n\n1. e4 e5 2. Nf3 Nc6',
        'Hero',
        'Opp',
        '1-0',
        '2026.12.01',
        'complete',
        250000
      );
      INSERT INTO reviews (game_id, engine, nodes, classifier_version, white_acc, black_acc)
      VALUES (1, 'Stockfish 19', 250000, 4, 91.2, 88.4);
      PRAGMA user_version = 2;
    `);
    const insertPos = raw.prepare(
      'INSERT INTO positions (review_id, ply, fen, move_uci, best_score, best_pv, second_score, class, accuracy) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const pos of positions) {
      insertPos.run(
        1,
        pos.ply,
        pos.fen,
        pos.moveUci,
        JSON.stringify(pos.bestScore),
        JSON.stringify(pos.bestPv),
        pos.secondScore ? JSON.stringify(pos.secondScore) : null,
        pos.ply === 0 ? null : 'best',
        pos.ply === 0 ? null : 95
      );
    }
    raw.close();

    const db = new AppDatabase(dir);
    try {
      expect(db.getUserVersion()).toBe(3);

      // Library uses backfilled time_control and Elo columns without reading pgn
      const [item] = db.listLibraryGames();
      expect(item?.timeControl).toBe('blitz');
      expect(item?.whiteEloEstimate).not.toBeNull();
      expect(item?.blackEloEstimate).not.toBeNull();

      // Missing summary_json is rebuilt transparently and cached
      const loaded = db.getReviewById(1)!;
      expect(loaded.summary.white.moveCount).toBe(10);
      expect(loaded.summary.black.moveCount).toBe(10);

      const checkDb = new Database(dbPath, { readonly: true });
      const row = checkDb
        .prepare('SELECT summary_json, white_moves, black_moves FROM reviews WHERE id = 1')
        .get() as { summary_json: string | null; white_moves: number; black_moves: number };
      const gameRow = checkDb
        .prepare('SELECT white_elo, black_elo, time_control FROM games WHERE id = 1')
        .get() as { white_elo: number | null; black_elo: number | null; time_control: string };
      checkDb.close();

      expect(row.summary_json).not.toBeNull();
      expect(row.white_moves).toBe(10);
      expect(row.black_moves).toBe(10);
      expect(gameRow).toEqual({ white_elo: 1750, black_elo: 1680, time_control: 'blitz' });
    } finally {
      db.close();
    }
  });
});
