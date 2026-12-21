import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { Chess } from 'chess.js';
import { createEmptyMoveClassCounts, getGamePhase } from '../../shared/accuracy';
import { CLASSIFIER_VERSION, gradeGamePositions } from '../../shared/classifier';
import { estimateElo, extractPgnEloRatings } from '../../shared/elo';
import { displayPlayerName, normalizePlayerName } from '../../shared/playerIdentity';
import { classifyTimeControl } from '../../shared/timeControl';
import {
  DEFAULT_APPEARANCE_SETTINGS,
  isAppThemeId,
  isBoardThemeId,
  isPieceStyleId,
  type AppSettings,
  type AppThemeId,
  type BoardThemeId,
  type DbStatus,
  type GamePhase,
  type GameRecord,
  type LibraryGameItem,
  type MoveClass,
  type PieceStyleId,
  type PlayerSettings,
  type PositionAnalysisRecord,
  type ReviewedGameStatsInput,
  type ReviewPreset,
  type ReviewStatus,
  type SavedReviewListItem,
  type SavedReviewRecord,
  type Score,
  type TerminalState
} from '../../shared/types';
import { computeGameHash, extractCanonicalSourceGameUrl } from './gameDedup';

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
  sourceGameUrl?: string | null;
}

export interface ImportGamesResult {
  inserted: number;
  updated: number;
  importedCount: number;
  skippedDuplicateCount: number;
  failedCount: number;
  importedGameIds: number[];
  games: GameRecord[];
}

export interface SaveReviewInput {
  gameId?: number;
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
  game_hash?: string | null;
  source_game_url?: string | null;
  review_status?: string | null;
  review_depth?: number | null;
  reviewed_at?: string | null;
  review_error?: string | null;
}

function mapGameRow(row: GameDbRow): GameRecord {
  const status = row.review_status;
  const reviewStatus: ReviewStatus =
    status === 'pending' || status === 'reviewing' || status === 'complete' || status === 'error'
      ? status
      : 'pending';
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
    playedAt: row.played_at,
    gameHash: row.game_hash ?? null,
    sourceGameUrl: row.source_game_url ?? null,
    reviewStatus,
    reviewDepth: typeof row.review_depth === 'number' ? row.review_depth : 0,
    reviewedAt: row.reviewed_at ?? null,
    reviewError: row.review_error ?? null
  };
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
  private preExistingDuplicateCount = 0;
  private reviewedStatsCache: ReviewedGameStatsInput[] | null = null;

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

  getPreExistingDuplicateCount(): number {
    return this.preExistingDuplicateCount;
  }

  private getGameColumns(): Set<string> {
    const cols = this.db.pragma('table_info(games)') as Array<{ name: string }>;
    return new Set(cols.map((c) => c.name));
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

    if (this.getUserVersion() < 2) {
      const migrateV2 = this.db.transaction(() => {
        const cols = this.getGameColumns();
        if (!cols.has('game_hash')) {
          this.db.exec('ALTER TABLE games ADD COLUMN game_hash TEXT');
        }
        if (!cols.has('source_game_url')) {
          this.db.exec('ALTER TABLE games ADD COLUMN source_game_url TEXT');
        }
        if (!cols.has('review_status')) {
          this.db.exec("ALTER TABLE games ADD COLUMN review_status TEXT NOT NULL DEFAULT 'pending'");
        }
        if (!cols.has('review_depth')) {
          this.db.exec('ALTER TABLE games ADD COLUMN review_depth INTEGER NOT NULL DEFAULT 0');
        }
        if (!cols.has('reviewed_at')) {
          this.db.exec('ALTER TABLE games ADD COLUMN reviewed_at TEXT');
        }
        if (!cols.has('review_error')) {
          this.db.exec('ALTER TABLE games ADD COLUMN review_error TEXT');
        }

        // Backfill game_hash and source_game_url for all existing rows safely (no crashing on pre-existing duplicates)
        const existingGames = this.db
          .prepare('SELECT id, pgn, white, black, result, played_at, game_hash, source_game_url FROM games ORDER BY id ASC')
          .all() as Array<{
          id: number;
          pgn: string;
          white: string;
          black: string;
          result: string;
          played_at: string;
          game_hash: string | null;
          source_game_url: string | null;
        }>;

        const updateDedupStmt = this.db.prepare(
          'UPDATE games SET game_hash = ?, source_game_url = ? WHERE id = ?'
        );

        const seenHashes = new Set<string>();
        const seenUrls = new Set<string>();
        let dupCount = 0;

        for (const row of existingGames) {
          const hash =
            row.game_hash ??
            computeGameHash({
              white: row.white,
              black: row.black,
              date: row.played_at || null,
              result: row.result,
              pgn: row.pgn
            });
          const url =
            row.source_game_url !== null
              ? row.source_game_url
              : extractCanonicalSourceGameUrl(row.pgn);

          if ((url && seenUrls.has(url)) || seenHashes.has(hash)) {
            dupCount++;
          } else {
            seenHashes.add(hash);
            if (url) seenUrls.add(url);
          }

          if (row.game_hash === null || (row.source_game_url === null && url !== null)) {
            updateDedupStmt.run(hash, url, row.id);
          }
        }
        this.preExistingDuplicateCount = dupCount;

        // Backfill review lifecycle from existing reviews table
        this.db.exec(`
          UPDATE games
          SET
            review_status = 'complete',
            review_depth = COALESCE((
              SELECT r.nodes FROM reviews r WHERE r.game_id = games.id ORDER BY r.id DESC LIMIT 1
            ), 0),
            reviewed_at = (
              SELECT r.created_at FROM reviews r WHERE r.game_id = games.id ORDER BY r.id DESC LIMIT 1
            ),
            review_error = NULL
          WHERE EXISTS (SELECT 1 FROM reviews r WHERE r.game_id = games.id);
        `);

        // Non-unique indexes so pre-existing duplicates never crash migration
        this.db.exec(`
          CREATE INDEX IF NOT EXISTS idx_games_game_hash ON games(game_hash);
          CREATE INDEX IF NOT EXISTS idx_games_source_game_url ON games(source_game_url);
          CREATE INDEX IF NOT EXISTS idx_games_review_status ON games(review_status);
          PRAGMA user_version = 2;
        `);
      });
      migrateV2();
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
    const rawAppTheme = this.getSetting('app_theme');

    const threads = Number.isFinite(rawThreads) && rawThreads >= 1 ? rawThreads : defaultThreads;
    const hashMb = Number.isFinite(rawHash) && rawHash >= 16 ? rawHash : 128;
    const reviewPreset: ReviewPreset =
      rawPreset === 'fast' || rawPreset === 'standard' || rawPreset === 'deep'
        ? rawPreset
        : 'fast';
    const boardTheme: BoardThemeId = isBoardThemeId(rawTheme)
      ? rawTheme
      : DEFAULT_APPEARANCE_SETTINGS.boardTheme;
    const pieceStyle: PieceStyleId = isPieceStyleId(rawPieces)
      ? rawPieces
      : DEFAULT_APPEARANCE_SETTINGS.pieceStyle;
    const appTheme: AppThemeId = isAppThemeId(rawAppTheme)
      ? rawAppTheme
      : DEFAULT_APPEARANCE_SETTINGS.appTheme;

    return { threads, hashMb, reviewPreset, boardTheme, pieceStyle, appTheme };
  }

  saveAppSettings(settings: AppSettings): void {
    this.db.transaction(() => {
      this.setSetting('threads', String(settings.threads));
      this.setSetting('hash_mb', String(settings.hashMb));
      this.setSetting('review_preset', settings.reviewPreset);
      this.setSetting('board_theme', settings.boardTheme);
      this.setSetting('piece_style', settings.pieceStyle);
      this.setSetting('app_theme', settings.appTheme);
    })();
  }

  getPlayerSettings(): PlayerSettings {
    const rawPrimary = this.getSetting('primary_player');
    const primaryPlayer =
      rawPrimary && displayPlayerName(rawPrimary).length > 0
        ? displayPlayerName(rawPrimary)
        : null;

    const rawAliases = this.getSetting('player_aliases');
    let playerAliases: string[] = [];
    if (rawAliases) {
      try {
        const parsed: unknown = JSON.parse(rawAliases);
        if (Array.isArray(parsed)) {
          const seen = new Set<string>();
          const primaryNorm = primaryPlayer ? normalizePlayerName(primaryPlayer) : '';
          for (const item of parsed) {
            if (typeof item !== 'string') continue;
            const display = displayPlayerName(item);
            const norm = normalizePlayerName(display);
            if (!norm || norm === primaryNorm || seen.has(norm)) continue;
            seen.add(norm);
            playerAliases.push(display);
          }
        }
      } catch {
        playerAliases = [];
      }
    }

    return { primaryPlayer, playerAliases };
  }

  savePlayerSettings(next: PlayerSettings): PlayerSettings {
    const primaryPlayer =
      next.primaryPlayer && displayPlayerName(next.primaryPlayer).length > 0
        ? displayPlayerName(next.primaryPlayer)
        : null;
    const primaryNorm = primaryPlayer ? normalizePlayerName(primaryPlayer) : '';
    const seen = new Set<string>();
    const cleanAliases: string[] = [];
    for (const alias of next.playerAliases) {
      const display = displayPlayerName(alias);
      const norm = normalizePlayerName(display);
      if (!norm || norm === primaryNorm || seen.has(norm)) continue;
      seen.add(norm);
      cleanAliases.push(display);
    }

    this.db.transaction(() => {
      if (primaryPlayer) {
        this.setSetting('primary_player', primaryPlayer);
      } else {
        this.db.prepare("DELETE FROM settings WHERE key = 'primary_player'").run();
      }
      this.setSetting('player_aliases', JSON.stringify(cleanAliases));
    })();

    return { primaryPlayer, playerAliases: cleanAliases };
  }

  getGameById(gameId: number): GameRecord | null {
    const row = this.db.prepare('SELECT * FROM games WHERE id = ?').get(gameId) as
      | GameDbRow
      | undefined;
    return row ? mapGameRow(row) : null;
  }

  upsertGame(input: UpsertGameInput): GameRecord {
    const gameHash = computeGameHash({
      white: input.white,
      black: input.black,
      date: input.playedAt || null,
      result: input.result,
      pgn: input.pgn
    });
    const sourceGameUrl = extractCanonicalSourceGameUrl(input.pgn, input.sourceGameUrl);

    this.db
      .prepare(
        `INSERT INTO games (source, source_id, pgn, white, black, result, eco, opening, played_at, game_hash, source_game_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(source, source_id) DO UPDATE SET
           pgn = excluded.pgn,
           white = excluded.white,
           black = excluded.black,
           result = excluded.result,
           eco = CASE WHEN excluded.eco <> '' THEN excluded.eco ELSE games.eco END,
           opening = CASE WHEN excluded.opening <> '' THEN excluded.opening ELSE games.opening END,
           played_at = CASE WHEN excluded.played_at <> '' THEN excluded.played_at ELSE games.played_at END,
           game_hash = excluded.game_hash,
           source_game_url = COALESCE(excluded.source_game_url, games.source_game_url)`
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
        input.playedAt,
        gameHash,
        sourceGameUrl
      );

    const row = this.db
      .prepare('SELECT * FROM games WHERE source = ? AND source_id = ?')
      .get(input.source, input.sourceId) as GameDbRow;

    return mapGameRow(row);
  }

  saveReview(input: SaveReviewInput): SavedReviewRecord {
    const reviewId = this.db.transaction(() => {
      let gameId = input.gameId;
      let pgn: string;
      if (gameId !== undefined) {
        const existing = this.db
          .prepare('SELECT id, pgn FROM games WHERE id = ?')
          .get(gameId) as { id: number; pgn: string } | undefined;
        if (!existing) {
          throw new Error(`Cannot save review: game ${gameId} was not found.`);
        }
        gameId = existing.id;
        pgn = existing.pgn;
      } else {
        pgn = input.game.pgn;
      }

      const { gradedPositions, summary } = gradeGamePositions(
        input.positions,
        extractPgnEloRatings(pgn)
      );

      if (gameId === undefined) {
        const game = this.upsertGame({
          ...input.game,
          eco: input.game.eco || summary.eco,
          opening: input.game.opening || summary.opening
        });
        gameId = game.id;
      }

      const insertReview = this.db.prepare(
        `INSERT INTO reviews (game_id, engine, nodes, classifier_version, white_acc, black_acc)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      const info = insertReview.run(
        gameId,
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

      // CRITICAL INVARIANT: update original game record in place; never insert a duplicate row.
      this.db
        .prepare(
          `UPDATE games
           SET
             review_status = 'complete',
             review_depth = ?,
             reviewed_at = datetime('now'),
             review_error = NULL,
             eco = CASE WHEN eco = '' AND ? <> '' THEN ? ELSE eco END,
             opening = CASE WHEN opening = '' AND ? <> '' THEN ? ELSE opening END
           WHERE id = ?`
        )
        .run(
          input.nodes,
          summary.eco,
          summary.eco,
          summary.opening,
          summary.opening,
          gameId
        );

      return createdReviewId;
    })();

    this.reviewedStatsCache = null;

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

    const { summary } = gradeGamePositions(rawPositions, extractPgnEloRatings(gameRow.pgn));

    const storedPositions = posRows.map((row, idx) => ({
      ...rawPositions[idx]!,
      classification: (row.class as MoveClass | null) ?? null,
      accuracy: row.accuracy
    }));

    return {
      id: reviewRow.id,
      gameId: reviewRow.game_id,
      game: mapGameRow(gameRow),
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

    const { gradedPositions, summary } = gradeGamePositions(
      existing.positions,
      extractPgnEloRatings(existing.game.pgn)
    );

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

    this.reviewedStatsCache = null;
    return this.loadReviewRecord(reviewId);
  }

  importGames(items: readonly UpsertGameInput[]): ImportGamesResult {
    let inserted = 0;
    let updated = 0;
    let skippedDuplicateCount = 0;
    const failedCount = 0;
    const importedGameIds: number[] = [];
    const games: GameRecord[] = [];

    const checkSourceStmt = this.db.prepare(
      'SELECT * FROM games WHERE source = ? AND source_id = ? LIMIT 1'
    );
    const checkUrlStmt = this.db.prepare(
      'SELECT * FROM games WHERE source_game_url = ? LIMIT 1'
    );
    const checkHashStmt = this.db.prepare(
      'SELECT * FROM games WHERE game_hash = ? LIMIT 1'
    );
    const insertStmt = this.db.prepare(
      `INSERT INTO games (source, source_id, pgn, white, black, result, eco, opening, played_at, game_hash, source_game_url, review_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
    );

    const seenHashesInBatch = new Set<string>();
    const seenUrlsInBatch = new Set<string>();

    this.db.transaction(() => {
      for (const item of items) {
        const gameHash = computeGameHash({
          white: item.white,
          black: item.black,
          date: item.playedAt || null,
          result: item.result,
          pgn: item.pgn
        });
        const sourceGameUrl = extractCanonicalSourceGameUrl(item.pgn, item.sourceGameUrl);

        // 1. Check duplicate within the same import batch
        if ((sourceGameUrl && seenUrlsInBatch.has(sourceGameUrl)) || seenHashesInBatch.has(gameHash)) {
          skippedDuplicateCount++;
          updated++;
          continue;
        }

        // 2. Check existing DB row by source_game_url (when non-null), game_hash, or (source, source_id)
        const existingByUrl = sourceGameUrl
          ? (checkUrlStmt.get(sourceGameUrl) as GameDbRow | undefined)
          : undefined;
        const existingByHash = existingByUrl
          ? undefined
          : (checkHashStmt.get(gameHash) as GameDbRow | undefined);
        const existingBySource =
          existingByUrl || existingByHash
            ? undefined
            : (checkSourceStmt.get(item.source, item.sourceId) as GameDbRow | undefined);

        const existing = existingByUrl ?? existingByHash ?? existingBySource;
        if (existing) {
          // Do NOT overwrite, reset, or re-enqueue skipped existing games.
          skippedDuplicateCount++;
          updated++;
          seenHashesInBatch.add(gameHash);
          if (sourceGameUrl) seenUrlsInBatch.add(sourceGameUrl);
          games.push(mapGameRow(existing));
          continue;
        }

        const info = insertStmt.run(
          item.source,
          item.sourceId,
          item.pgn,
          item.white,
          item.black,
          item.result,
          item.eco,
          item.opening,
          item.playedAt,
          gameHash,
          sourceGameUrl
        );
        const newId = Number(info.lastInsertRowid);
        const insertedRow = this.db.prepare('SELECT * FROM games WHERE id = ?').get(newId) as GameDbRow;

        seenHashesInBatch.add(gameHash);
        if (sourceGameUrl) seenUrlsInBatch.add(sourceGameUrl);
        inserted++;
        importedGameIds.push(newId);
        games.push(mapGameRow(insertedRow));
      }
    })();

    return {
      inserted,
      updated,
      importedCount: inserted,
      skippedDuplicateCount,
      failedCount,
      importedGameIds,
      games
    };
  }

  listLibraryGames(): LibraryGameItem[] {
    const rows = this.db
      .prepare(
        `SELECT
           g.id, g.source, g.source_id, g.pgn, g.white, g.black, g.result, g.eco, g.opening, g.played_at,
           g.source_game_url, g.review_status, g.review_depth, g.reviewed_at, g.review_error,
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
      pgn: string;
      white: string;
      black: string;
      result: string;
      eco: string;
      opening: string;
      played_at: string;
      source_game_url: string | null;
      review_status: string | null;
      review_depth: number | null;
      reviewed_at: string | null;
      review_error: string | null;
      latest_review_id: number | null;
      white_acc: number | null;
      black_acc: number | null;
      white_moves: number | null;
      black_moves: number | null;
    }>;

    return rows.map((row) => {
      const ratings = extractPgnEloRatings(row.pgn);
      const whiteMoves = row.white_moves ?? 0;
      const blackMoves = row.black_moves ?? 0;
      const totalGameMoves = Math.ceil((whiteMoves + blackMoves) / 2);
      const rawStatus = row.review_status;
      const reviewStatus: ReviewStatus =
        rawStatus === 'pending' ||
        rawStatus === 'reviewing' ||
        rawStatus === 'complete' ||
        rawStatus === 'error'
          ? rawStatus
          : row.latest_review_id !== null
            ? 'complete'
            : 'pending';

      return {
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
          row.white_acc !== null
            ? estimateElo(row.white_acc, whiteMoves, {
                playerElo: ratings.white,
                opponentElo: ratings.black,
                totalGameMoves,
                opponentAccuracy: row.black_acc
              })
            : null,
        blackEloEstimate:
          row.black_acc !== null
            ? estimateElo(row.black_acc, blackMoves, {
                playerElo: ratings.black,
                opponentElo: ratings.white,
                totalGameMoves,
                opponentAccuracy: row.white_acc
              })
            : null,
        reviewStatus,
        reviewDepth: typeof row.review_depth === 'number' ? row.review_depth : 0,
        reviewedAt: row.reviewed_at ?? null,
        reviewError: row.review_error ?? null,
        sourceGameUrl: row.source_game_url ?? null,
        timeControl: classifyTimeControl(row.pgn)
      };
    });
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
      game: mapGameRow(row),
      latestReview: latestRow ? this.getReviewById(latestRow.id) : null
    };
  }

  deleteGame(gameId: number): boolean {
    const deleted = this.db.transaction(() => {
      const result = this.db.prepare('DELETE FROM games WHERE id = ?').run(gameId);
      return result.changes === 1;
    })();
    if (deleted) {
      this.reviewedStatsCache = null;
    }
    return deleted;
  }

  resetOrphanedReviews(): number {
    const res = this.db
      .prepare("UPDATE games SET review_status = 'pending' WHERE review_status = 'reviewing'")
      .run();
    return res.changes;
  }

  listPendingReviewGameIds(): number[] {
    const rows = this.db
      .prepare("SELECT id FROM games WHERE review_status = 'pending' ORDER BY id DESC")
      .all() as Array<{ id: number }>;
    return rows.map((r) => r.id);
  }

  setGameReviewStatus(
    gameId: number,
    status: ReviewStatus,
    options?: { error?: string | null; depth?: number }
  ): void {
    const errorVal = options?.error ?? null;
    if (options?.depth !== undefined) {
      this.db
        .prepare('UPDATE games SET review_status = ?, review_error = ?, review_depth = ? WHERE id = ?')
        .run(status, errorVal, options.depth, gameId);
    } else {
      this.db
        .prepare('UPDATE games SET review_status = ?, review_error = ? WHERE id = ?')
        .run(status, errorVal, gameId);
    }
  }

  retryFailedReviews(): number[] {
    const rows = this.db
      .prepare("SELECT id FROM games WHERE review_status = 'error' ORDER BY id DESC")
      .all() as Array<{ id: number }>;
    if (rows.length > 0) {
      this.db
        .prepare("UPDATE games SET review_status = 'pending', review_error = NULL WHERE review_status = 'error'")
        .run();
    }
    return rows.map((r) => r.id);
  }

  getReviewLifecycleCounts(): {
    total: number;
    completed: number;
    pending: number;
    reviewing: number;
    errorCount: number;
  } {
    const row = this.db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN review_status = 'complete' THEN 1 ELSE 0 END) AS completed,
           SUM(CASE WHEN review_status = 'pending' THEN 1 ELSE 0 END) AS pending,
           SUM(CASE WHEN review_status = 'reviewing' THEN 1 ELSE 0 END) AS reviewing,
           SUM(CASE WHEN review_status = 'error' THEN 1 ELSE 0 END) AS error_count
         FROM games`
      )
      .get() as {
      total: number;
      completed: number | null;
      pending: number | null;
      reviewing: number | null;
      error_count: number | null;
    };

    return {
      total: row.total ?? 0,
      completed: row.completed ?? 0,
      pending: row.pending ?? 0,
      reviewing: row.reviewing ?? 0,
      errorCount: row.error_count ?? 0
    };
  }

  /**
   * Efficiently loads reviewed game stats inputs (cached until a review saves/regrades or a game is deleted).
   */
  getReviewedGamesForStats(): ReviewedGameStatsInput[] {
    if (this.reviewedStatsCache) {
      return this.reviewedStatsCache;
    }

    const rows = this.db
      .prepare(
        `SELECT
           g.id AS game_id, g.pgn, g.white, g.black, g.result, g.eco, g.opening, g.played_at,
           r.id AS review_id, r.white_acc, r.black_acc
         FROM games g
         JOIN reviews r ON r.id = (
           SELECT r2.id FROM reviews r2 WHERE r2.game_id = g.id ORDER BY r2.id DESC LIMIT 1
         )
         WHERE g.review_status = 'complete'
         ORDER BY g.id ASC`
      )
      .all() as Array<{
      game_id: number;
      pgn: string;
      white: string;
      black: string;
      result: string;
      eco: string;
      opening: string;
      played_at: string;
      review_id: number;
      white_acc: number;
      black_acc: number;
    }>;

    const posStmt = this.db.prepare(
      'SELECT ply, fen, move_uci, best_score, best_pv, second_score, class, accuracy FROM positions WHERE review_id = ? ORDER BY ply ASC'
    );

    const results: ReviewedGameStatsInput[] = [];

    for (const row of rows) {
      const posRows = posStmt.all(row.review_id) as Array<{
        ply: number;
        fen: string;
        move_uci: string | null;
        best_score: string;
        best_pv: string;
        second_score: string | null;
        class: string | null;
        accuracy: number | null;
      }>;

      const rawPositions: PositionAnalysisRecord[] = posRows.map((p) => ({
        ply: p.ply,
        fen: p.fen,
        moveUci: p.move_uci,
        bestScore: JSON.parse(p.best_score) as Score,
        bestPv: JSON.parse(p.best_pv) as string[],
        secondScore: p.second_score ? (JSON.parse(p.second_score) as Score) : null,
        terminal: inferTerminalFromFen(p.fen)
      }));

      const { summary } = gradeGamePositions(rawPositions, extractPgnEloRatings(row.pgn));

      const emptyPhaseCounts = () => ({
        opening: { moves: 0, blunders: 0, mistakes: 0, misses: 0, cpLossSum: 0, cpLossCount: 0 },
        middlegame: { moves: 0, blunders: 0, mistakes: 0, misses: 0, cpLossSum: 0, cpLossCount: 0 },
        endgame: { moves: 0, blunders: 0, mistakes: 0, misses: 0, cpLossSum: 0, cpLossCount: 0 }
      });

      const whitePhaseCounts = emptyPhaseCounts();
      const blackPhaseCounts = emptyPhaseCounts();
      const whiteCounts = createEmptyMoveClassCounts();
      const blackCounts = createEmptyMoveClassCounts();

      for (let i = 1; i < posRows.length; i++) {
        const before = rawPositions[i - 1];
        const curr = posRows[i]!;
        if (!before) continue;
        const isWhiteMove = curr.ply % 2 === 1;
        const phase: GamePhase = getGamePhase(before.fen, curr.ply);
        const cls = (curr.class as MoveClass | null) ?? null;

        const targetCounts = isWhiteMove ? whiteCounts : blackCounts;
        const targetPhase = isWhiteMove ? whitePhaseCounts[phase] : blackPhaseCounts[phase];
        targetPhase.moves += 1;

        if (cls) {
          targetCounts[cls] += 1;
          if (cls === 'blunder') targetPhase.blunders += 1;
          else if (cls === 'mistake') targetPhase.mistakes += 1;
          else if (cls === 'miss') targetPhase.misses += 1;
        }

        // Compute centipawn loss when both before and after scores are centipawn values
        const afterScore = rawPositions[i]?.bestScore;
        if (afterScore && 'cp' in before.bestScore && 'cp' in afterScore) {
          const loss = isWhiteMove
            ? Math.max(0, before.bestScore.cp - afterScore.cp)
            : Math.max(0, afterScore.cp - before.bestScore.cp);
          targetPhase.cpLossSum += Math.min(1000, loss);
          targetPhase.cpLossCount += 1;
        }
      }

      results.push({
        gameId: row.game_id,
        reviewId: row.review_id,
        white: row.white,
        black: row.black,
        result: row.result,
        eco: row.eco || summary.eco,
        opening: row.opening || summary.opening,
        playedAt: row.played_at,
        timeControl: classifyTimeControl(row.pgn),
        whiteAcc: row.white_acc,
        blackAcc: row.black_acc,
        whiteMoveCount: summary.white.moveCount,
        blackMoveCount: summary.black.moveCount,
        whiteEloEstimate: summary.white.eloEstimate,
        blackEloEstimate: summary.black.eloEstimate,
        whiteCounts: summary.white.moveCount > 0 ? summary.white.counts : whiteCounts,
        blackCounts: summary.black.moveCount > 0 ? summary.black.counts : blackCounts,
        whitePhaseAcc: summary.white.phaseAccuracy,
        blackPhaseAcc: summary.black.phaseAccuracy,
        whitePhaseCounts,
        blackPhaseCounts
      });
    }

    this.reviewedStatsCache = results;
    return results;
  }

  close(): void {
    this.db.close();
  }
}
