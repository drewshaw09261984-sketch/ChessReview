import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { Chess } from 'chess.js';
import { CLASSIFIER_VERSION, gradeGamePositions } from '../../shared/classifier';
import { estimateElo } from '../../shared/elo';
import type {
  AppSettings,
  BoardThemeId,
  DbStatus,
  GameRecord,
  LibraryGameItem,
  MoveClass,
  PieceStyleId,
  PositionAnalysisRecord,
  ReviewPreset,
  SavedReviewListItem,
  SavedReviewRecord,
  Score,
  TerminalState
} from '../../shared/types';

export interface UpsertGameInput {
  source: string;
  sourceId: string;
  pgn: string;
  white: string;
  black: string;
  result: string;
  eco: string;
  opening: string;
  playedAt: string;
}

export interface SaveReviewInput {
  game: UpsertGameInput;
  engine: string;
  nodes: number;
  positions: PositionAnalysisRecord[];
}

interface GameDbRow {
  id: number;
  source: string;
  source_id: string;
  pgn: string;
  white: string;
  black: string;
  result: string;
  eco: string;
  opening: string;
  played_at: string;
}

interface ReviewDbRow {
  id: number;
  game_id: number;
  engine: string;
  nodes: number;
  classifier_version: number;
  white_acc: number;
  black_acc: number;
  created_at: string;
}

interface PositionDbRow {
  review_id: number;
  ply: number;
  fen: string;
  move_uci: string | null;
  best_score: string;
  best_pv: string;
  second_score: string | null;
  class: string | null;
  accuracy: number | null;
}

function inferTerminalFromFen(fen: string): TerminalState | null {
  try {
    const chess = new Chess(fen);
    if (!chess.isGameOver()) return null;
    if (chess.isCheckmate()) {
      return {
        outcome: 'checkmate',
        winner: chess.turn() === 'w' ? 'b' : 'w'
      };
    }
    if (chess.isStalemate()) {
      return { outcome: 'stalemate', winner: null };
    }
    return { outcome: 'draw', winner: null };
  } catch {
    return null;
  }
}

export class AppDatabase {
  private readonly dbPath: string;
  private readonly db: Database.Database;

  constructor(userDataDir: string, fileName: string = 'chess-review.db') {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.dbPath = path.join(userDataDir, fileName);
    this.db = new Database(this.dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.migrate();
  }

  getPath(): string {
    return this.dbPath;
  }

  getUserVersion(): number {
    const row = this.db.pragma('user_version', { simple: true });
    return typeof row === 'number' ? row : Number(row ?? 0);
  }

  private migrate(): void {
    const current = this.getUserVersion();
    if (current < 1) {
      const migrateV1 = this.db.transaction(() => {
        this.db.exec(`
          DROP TABLE IF EXISTS _phase1_health;

          CREATE TABLE IF NOT EXISTS games (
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

          CREATE TABLE IF NOT EXISTS reviews (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
            engine TEXT NOT NULL,
            nodes INTEGER NOT NULL,
            classifier_version INTEGER NOT NULL,
            white_acc REAL NOT NULL,
            black_acc REAL NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );

          CREATE TABLE IF NOT EXISTS positions (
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

          CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
          );

          CREATE INDEX IF NOT EXISTS idx_reviews_game_id ON reviews(game_id);
          PRAGMA user_version = 1;
        `);
      });
      migrateV1();
    }
  }

  runHealthCheck(): DbStatus {
    try {
      const journalRow = this.db.pragma('journal_mode', { simple: true });
      const journalMode = typeof journalRow === 'string' ? journalRow : String(journalRow ?? 'unknown');
      const userVersion = this.getUserVersion();

      const stamp = new Date().toISOString();
      this.setSetting('db_health_checked_at', stamp);
      const readBack = this.getSetting('db_health_checked_at');

      const countRow = this.db
        .prepare('SELECT COUNT(*) AS cnt FROM reviews')
        .get() as { cnt: number } | undefined;

      const roundTripOk = readBack === stamp;

      return {
        ok: roundTripOk,
        path: this.dbPath,
        journalMode,
        userVersion,
        testRoundTripOk: roundTripOk,
        rowCount: countRow?.cnt ?? 0,
        error: roundTripOk ? null : 'Round-trip read/write verification failed.'
      };
    } catch (err) {
      return {
        ok: false,
        path: this.dbPath,
        journalMode: 'error',
        userVersion: 0,
        testRoundTripOk: false,
        rowCount: 0,
        error: err instanceof Error ? err.message : 'Unknown SQLite error'
      };
    }
  }

  getSetting(key: string): string | null {
    const row = this.db
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get(key) as { value: string } | undefined;
    return row ? row.value : null;
  }

  setSetting(key: string, value: string): void {
    this.db
      .prepare(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      )
      .run(key, value);
  }

  getAppSettings(defaultThreads: number): AppSettings {
    const rawThreads = Number.parseInt(this.getSetting('threads') ?? '', 10);
    const rawHash = Number.parseInt(this.getSetting('hash_mb') ?? '', 10);
    const rawPreset = this.getSetting('review_preset');
    const rawTheme = this.getSetting('board_theme');
    const rawPieces = this.getSetting('piece_style');

    const threads = Number.isFinite(rawThreads) && rawThreads >= 1 ? rawThreads : defaultThreads;
    const hashMb = Number.isFinite(rawHash) && rawHash >= 16 ? rawHash : 128;
    const reviewPreset: ReviewPreset =
      rawPreset === 'fast' || rawPreset === 'standard' || rawPreset === 'deep'
        ? rawPreset
        : 'fast';
    const boardTheme: BoardThemeId =
      rawTheme === 'tournament_green' ||
      rawTheme === 'walnut' ||
      rawTheme === 'slate_blue' ||
      rawTheme === 'midnight'
        ? rawTheme
        : 'slate_blue';
    const pieceStyle: PieceStyleId =
      rawPieces === 'classic' || rawPieces === 'tactical_cyan' || rawPieces === 'high_contrast'
        ? rawPieces
        : 'classic';

    return { threads, hashMb, reviewPreset, boardTheme, pieceStyle };
  }

  saveAppSettings(settings: AppSettings): void {
    this.db.transaction(() => {
      this.setSetting('threads', String(settings.threads));
      this.setSetting('hash_mb', String(settings.hashMb));
      this.setSetting('review_preset', settings.reviewPreset);
      this.setSetting('board_theme', settings.boardTheme);
      this.setSetting('piece_style', settings.pieceStyle);
    })();
  }

  upsertGame(input: UpsertGameInput): GameRecord {
    this.db
      .prepare(
        `INSERT INTO games (source, source_id, pgn, white, black, result, eco, opening, played_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(source, source_id) DO UPDATE SET
           pgn = excluded.pgn,
           white = excluded.white,
           black = excluded.black,
           result = excluded.result,
           eco = CASE WHEN excluded.eco <> '' THEN excluded.eco ELSE games.eco END,
           opening = CASE WHEN excluded.opening <> '' THEN excluded.opening ELSE games.opening END,
           played_at = CASE WHEN excluded.played_at <> '' THEN excluded.played_at ELSE games.played_at END`
      )
      .run(
        input.source,
        input.sourceId,
        input.pgn,
        input.white,
        input.black,
        input.result,
        input.eco,
        input.opening,
        input.playedAt
      );

    const row = this.db
      .prepare('SELECT * FROM games WHERE source = ? AND source_id = ?')
      .get(input.source, input.sourceId) as GameDbRow;

    return {
      id: row.id,
      source: row.source,
      sourceId: row.source_id,
      pgn: row.pgn,
      white: row.white,
      black: row.black,
      result: row.result,
      eco: row.eco,
      opening: row.opening,
      playedAt: row.played_at
    };
  }

  saveReview(input: SaveReviewInput): SavedReviewRecord {
    const { gradedPositions, summary } = gradeGamePositions(input.positions);

    const reviewId = this.db.transaction(() => {
      const game = this.upsertGame({
        ...input.game,
        eco: input.game.eco || summary.eco,
        opening: input.game.opening || summary.opening
      });

      const insertReview = this.db.prepare(
        `INSERT INTO reviews (game_id, engine, nodes, classifier_version, white_acc, black_acc)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      const info = insertReview.run(
        game.id,
        input.engine,
        input.nodes,
        CLASSIFIER_VERSION,
        summary.white.accuracy,
        summary.black.accuracy
      );

      const createdReviewId = Number(info.lastInsertRowid);
      const insertPos = this.db.prepare(
        `INSERT INTO positions (review_id, ply, fen, move_uci, best_score, best_pv, second_score, class, accuracy)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const pos of gradedPositions) {
        insertPos.run(
          createdReviewId,
          pos.ply,
          pos.fen,
          pos.moveUci,
          JSON.stringify(pos.bestScore),
          JSON.stringify(pos.bestPv),
          pos.secondScore ? JSON.stringify(pos.secondScore) : null,
          pos.classification,
          pos.accuracy
        );
      }

      return createdReviewId;
    })();

    const saved = this.getReviewById(reviewId);
    if (!saved) {
      throw new Error(`Failed to reload saved review ${reviewId}`);
    }
    return saved;
  }

  listReviews(): SavedReviewListItem[] {
    const rows = this.db
      .prepare(
        `SELECT
           r.id, r.game_id, r.nodes, r.classifier_version, r.white_acc, r.black_acc, r.created_at,
           g.white, g.black, g.result, g.eco, g.opening
         FROM reviews r
         JOIN games g ON g.id = r.game_id
         ORDER BY r.id DESC`
      )
      .all() as Array<{
      id: number;
      game_id: number;
      nodes: number;
      classifier_version: number;
      white_acc: number;
      black_acc: number;
      created_at: string;
      white: string;
      black: string;
      result: string;
      eco: string;
      opening: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      gameId: r.game_id,
      white: r.white,
      black: r.black,
      result: r.result,
      eco: r.eco,
      opening: r.opening,
      nodes: r.nodes,
      classifierVersion: r.classifier_version,
      whiteAcc: r.white_acc,
      blackAcc: r.black_acc,
      createdAt: r.created_at
    }));
  }

  getReviewById(reviewId: number): SavedReviewRecord | null {
    const saved = this.loadReviewRecord(reviewId);
    if (!saved) return null;
    return saved.classifierVersion === CLASSIFIER_VERSION ? saved : this.regradeReview(reviewId);
  }

  private loadReviewRecord(reviewId: number): SavedReviewRecord | null {
    const reviewRow = this.db
      .prepare('SELECT * FROM reviews WHERE id = ?')
      .get(reviewId) as ReviewDbRow | undefined;
    if (!reviewRow) return null;

    const gameRow = this.db
      .prepare('SELECT * FROM games WHERE id = ?')
      .get(reviewRow.game_id) as GameDbRow | undefined;
    if (!gameRow) return null;

    const posRows = this.db
      .prepare('SELECT * FROM positions WHERE review_id = ? ORDER BY ply ASC')
      .all(reviewId) as PositionDbRow[];

    const rawPositions: PositionAnalysisRecord[] = posRows.map((row) => ({
      ply: row.ply,
      fen: row.fen,
      moveUci: row.move_uci,
      bestScore: JSON.parse(row.best_score) as Score,
      bestPv: JSON.parse(row.best_pv) as string[],
      secondScore: row.second_score ? (JSON.parse(row.second_score) as Score) : null,
      terminal: inferTerminalFromFen(row.fen)
    }));

    const { summary } = gradeGamePositions(rawPositions);

    const storedPositions = posRows.map((row, idx) => ({
      ...rawPositions[idx]!,
      classification: (row.class as MoveClass | null) ?? null,
      accuracy: row.accuracy
    }));

    return {
      id: reviewRow.id,
      gameId: reviewRow.game_id,
      game: {
        id: gameRow.id,
        source: gameRow.source,
        sourceId: gameRow.source_id,
        pgn: gameRow.pgn,
        white: gameRow.white,
        black: gameRow.black,
        result: gameRow.result,
        eco: gameRow.eco,
        opening: gameRow.opening,
        playedAt: gameRow.played_at
      },
      engine: reviewRow.engine,
      nodes: reviewRow.nodes,
      classifierVersion: reviewRow.classifier_version,
      whiteAcc: reviewRow.white_acc,
      blackAcc: reviewRow.black_acc,
      summary,
      positions: storedPositions,
      createdAt: reviewRow.created_at
    };
  }

  regradeReview(reviewId: number): SavedReviewRecord | null {
    const existing = this.loadReviewRecord(reviewId);
    if (!existing) return null;

    const { gradedPositions, summary } = gradeGamePositions(existing.positions);

    this.db.transaction(() => {
      this.db
        .prepare(
          'UPDATE reviews SET classifier_version = ?, white_acc = ?, black_acc = ? WHERE id = ?'
        )
        .run(CLASSIFIER_VERSION, summary.white.accuracy, summary.black.accuracy, reviewId);

      const updatePos = this.db.prepare(
        'UPDATE positions SET class = ?, accuracy = ? WHERE review_id = ? AND ply = ?'
      );
      for (const pos of gradedPositions) {
        updatePos.run(pos.classification, pos.accuracy, reviewId, pos.ply);
      }
    })();

    return this.loadReviewRecord(reviewId);
  }

  importGames(items: readonly UpsertGameInput[]): {
    inserted: number;
    updated: number;
    games: GameRecord[];
  } {
    let inserted = 0;
    let updated = 0;
    const games: GameRecord[] = [];

    const checkStmt = this.db.prepare(
      'SELECT id FROM games WHERE source = ? AND source_id = ?'
    );

    this.db.transaction(() => {
      for (const item of items) {
        const existing = checkStmt.get(item.source, item.sourceId) as { id: number } | undefined;
        if (existing) {
          updated++;
        } else {
          inserted++;
        }
        games.push(this.upsertGame(item));
      }
    })();

    return { inserted, updated, games };
  }

  listLibraryGames(): LibraryGameItem[] {
    const rows = this.db
      .prepare(
        `SELECT
           g.id, g.source, g.source_id, g.white, g.black, g.result, g.eco, g.opening, g.played_at,
           r.id AS latest_review_id, r.white_acc, r.black_acc,
           (SELECT COUNT(*) FROM positions p WHERE p.review_id = r.id AND p.ply > 0 AND p.ply % 2 = 1) AS white_moves,
           (SELECT COUNT(*) FROM positions p WHERE p.review_id = r.id AND p.ply > 0 AND p.ply % 2 = 0) AS black_moves
         FROM games g
         LEFT JOIN reviews r ON r.id = (
           SELECT r2.id FROM reviews r2 WHERE r2.game_id = g.id ORDER BY r2.id DESC LIMIT 1
         )
         ORDER BY g.id DESC`
      )
      .all() as Array<{
      id: number;
      source: string;
      source_id: string;
      white: string;
      black: string;
      result: string;
      eco: string;
      opening: string;
      played_at: string;
      latest_review_id: number | null;
      white_acc: number | null;
      black_acc: number | null;
      white_moves: number | null;
      black_moves: number | null;
    }>;

    return rows.map((row) => ({
      id: row.id,
      source: row.source,
      sourceId: row.source_id,
      white: row.white,
      black: row.black,
      result: row.result,
      eco: row.eco,
      opening: row.opening,
      playedAt: row.played_at,
      latestReviewId: row.latest_review_id,
      whiteAcc: row.white_acc,
      blackAcc: row.black_acc,
      whiteEloEstimate:
        row.white_acc !== null && (row.white_moves ?? 0) >= 10
          ? estimateElo(row.white_acc, row.white_moves ?? 0)
          : null,
      blackEloEstimate:
        row.black_acc !== null && (row.black_moves ?? 0) >= 10
          ? estimateElo(row.black_acc, row.black_moves ?? 0)
          : null
    }));
  }

  loadGameWithLatestReview(
    gameId: number
  ): { game: GameRecord; latestReview: SavedReviewRecord | null } | null {
    const row = this.db.prepare('SELECT * FROM games WHERE id = ?').get(gameId) as
      | GameDbRow
      | undefined;
    if (!row) return null;

    const latestRow = this.db
      .prepare('SELECT id FROM reviews WHERE game_id = ? ORDER BY id DESC LIMIT 1')
      .get(gameId) as { id: number } | undefined;

    return {
      game: {
        id: row.id,
        source: row.source,
        sourceId: row.source_id,
        pgn: row.pgn,
        white: row.white,
        black: row.black,
        result: row.result,
        eco: row.eco,
        opening: row.opening,
        playedAt: row.played_at
      },
      latestReview: latestRow ? this.getReviewById(latestRow.id) : null
    };
  }

  deleteGame(gameId: number): boolean {
    return this.db.transaction(() => {
      const result = this.db.prepare('DELETE FROM games WHERE id = ?').run(gameId);
      return result.changes === 1;
    })();
  }

  close(): void {
    this.db.close();
  }
}
