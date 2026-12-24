import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { Chess } from 'chess.js';
import { computeGameAccuracy, createEmptyMoveClassCounts, getGamePhase } from '../../shared/accuracy';
import { CLASSIFIER_VERSION, gradeGamePositions } from '../../shared/classifier';
import { estimateElo, extractPgnEloRatings } from '../../shared/elo';
import { lookupOpeningByFen } from '../../shared/openings';
import { displayPlayerName, normalizePlayerName } from '../../shared/playerIdentity';
import { classifyTimeControl } from '../../shared/timeControl';
import { scoreToWhiteWinProb } from '../../shared/winProb';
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
  canonicalMovetext?: string;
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
  summary_json?: string | null;
  white_moves?: number | null;
  black_moves?: number | null;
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

function inferTerminalFromFen(fen: string, bestScore?: Score): TerminalState | null {
  if (bestScore) {
    // Non-zero cp or non-zero mate can never be a terminal position.
    if ('cp' in bestScore && bestScore.cp !== 0) return null;
    if ('mate' in bestScore && bestScore.mate !== 0) return null;
  }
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

function inferTerminalFast(fen: string, bestScore: Score): TerminalState | null {
  if ('mate' in bestScore && bestScore.mate === 0) {
    const parts = fen.split(' ');
    const sideToMove = parts[1];
    return {
      outcome: 'checkmate',
      winner: sideToMove === 'w' ? 'b' : 'w'
    };
  }
  return null;
}

export class AppDatabase {
  private readonly dbPath: string;
  private readonly db: Database.Database;
  private preExistingDuplicateCount = 0;
  private reviewedStatsByReviewId = new Map<number, ReviewedGameStatsInput>();

  constructor(userDataDir: string, fileName: string = 'chess-review.db') {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.dbPath = path.join(userDataDir, fileName);
    this.db = new Database(this.dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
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

  private getTableColumns(tableName: string): Set<string> {
    const cols = this.db.pragma(`table_info(${tableName})`) as Array<{ name: string }>;
    return new Set(cols.map((c) => c.name));
  }

  private getGameColumns(): Set<string> {
    return this.getTableColumns('games');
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

    if (this.getUserVersion() < 3) {
      const migrateV3 = this.db.transaction(() => {
        const gameCols = this.getTableColumns('games');
        if (!gameCols.has('white_elo')) {
          this.db.exec('ALTER TABLE games ADD COLUMN white_elo INTEGER');
        }
        if (!gameCols.has('black_elo')) {
          this.db.exec('ALTER TABLE games ADD COLUMN black_elo INTEGER');
        }
        if (!gameCols.has('time_control')) {
          this.db.exec("ALTER TABLE games ADD COLUMN time_control TEXT NOT NULL DEFAULT 'unknown'");
        }

        const reviewCols = this.getTableColumns('reviews');
        if (!reviewCols.has('summary_json')) {
          this.db.exec('ALTER TABLE reviews ADD COLUMN summary_json TEXT');
        }
        if (!reviewCols.has('white_moves')) {
          this.db.exec('ALTER TABLE reviews ADD COLUMN white_moves INTEGER');
        }
        if (!reviewCols.has('black_moves')) {
          this.db.exec('ALTER TABLE reviews ADD COLUMN black_moves INTEGER');
        }

        // Backfill precomputed Elo ratings and time control for existing games
        const allGames = this.db
          .prepare('SELECT id, pgn FROM games')
          .all() as Array<{ id: number; pgn: string }>;
        const updateGameMeta = this.db.prepare(
          'UPDATE games SET white_elo = ?, black_elo = ?, time_control = ? WHERE id = ?'
        );
        for (const g of allGames) {
          const ratings = extractPgnEloRatings(g.pgn);
          const tc = classifyTimeControl(g.pgn);
          updateGameMeta.run(ratings.white, ratings.black, tc, g.id);
        }

        // Backfill precomputed move counts on existing reviews
        this.db.exec(`
          UPDATE reviews
          SET
            white_moves = (SELECT COUNT(*) FROM positions p WHERE p.review_id = reviews.id AND p.ply > 0 AND p.ply % 2 = 1),
            black_moves = (SELECT COUNT(*) FROM positions p WHERE p.review_id = reviews.id AND p.ply > 0 AND p.ply % 2 = 0)
          WHERE white_moves IS NULL OR black_moves IS NULL;

          CREATE INDEX IF NOT EXISTS idx_reviews_game_id_id ON reviews(game_id, id DESC);
          PRAGMA user_version = 3;
        `);
      });
      migrateV3();
    }
  }

  getReviewCount(): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM reviews')
      .get() as { cnt: number } | undefined;
    return row?.cnt ?? 0;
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
      pgn: input.pgn,
      canonicalMovetext: input.canonicalMovetext
    });
    const sourceGameUrl = extractCanonicalSourceGameUrl(input.pgn, input.sourceGameUrl);
    const ratings = extractPgnEloRatings(input.pgn);
    const timeControl = classifyTimeControl(input.pgn);

    this.db
      .prepare(
        `INSERT INTO games (source, source_id, pgn, white, black, result, eco, opening, played_at, game_hash, source_game_url, white_elo, black_elo, time_control)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(source, source_id) DO UPDATE SET
           pgn = excluded.pgn,
           white = excluded.white,
           black = excluded.black,
           result = excluded.result,
           eco = CASE WHEN excluded.eco <> '' THEN excluded.eco ELSE games.eco END,
           opening = CASE WHEN excluded.opening <> '' THEN excluded.opening ELSE games.opening END,
           played_at = CASE WHEN excluded.played_at <> '' THEN excluded.played_at ELSE games.played_at END,
           game_hash = excluded.game_hash,
           source_game_url = COALESCE(excluded.source_game_url, games.source_game_url),
           white_elo = excluded.white_elo,
           black_elo = excluded.black_elo,
           time_control = excluded.time_control`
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
        sourceGameUrl,
        ratings.white,
        ratings.black,
        timeControl
      );

    const row = this.db
      .prepare('SELECT * FROM games WHERE source = ? AND source_id = ?')
      .get(input.source, input.sourceId) as GameDbRow;

    return mapGameRow(row);
  }

  saveReview(input: SaveReviewInput): SavedReviewRecord {
    const saved = this.db.transaction(() => {
      let gameId = input.gameId;
      let pgn: string;
      let preloadedGameRow: GameDbRow | undefined;
      if (gameId !== undefined) {
        const existing = this.db
          .prepare('SELECT * FROM games WHERE id = ?')
          .get(gameId) as GameDbRow | undefined;
        if (!existing) {
          throw new Error(`Cannot save review: game ${gameId} was not found.`);
        }
        gameId = existing.id;
        pgn = existing.pgn;
        preloadedGameRow = existing;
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
        `INSERT INTO reviews (game_id, engine, nodes, classifier_version, white_acc, black_acc, summary_json, white_moves, black_moves)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const info = insertReview.run(
        gameId,
        input.engine,
        input.nodes,
        CLASSIFIER_VERSION,
        summary.white.accuracy,
        summary.black.accuracy,
        JSON.stringify(summary),
        summary.white.moveCount,
        summary.black.moveCount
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

      const finalGameRow =
        (this.db.prepare('SELECT * FROM games WHERE id = ?').get(gameId) as GameDbRow | undefined) ??
        preloadedGameRow!;
      const reviewRow = this.db
        .prepare('SELECT created_at FROM reviews WHERE id = ?')
        .get(createdReviewId) as { created_at: string };

      const record: SavedReviewRecord = {
        id: createdReviewId,
        gameId,
        game: mapGameRow(finalGameRow),
        engine: input.engine,
        nodes: input.nodes,
        classifierVersion: CLASSIFIER_VERSION,
        whiteAcc: summary.white.accuracy,
        blackAcc: summary.black.accuracy,
        summary,
        positions: gradedPositions,
        createdAt: reviewRow.created_at
      };
      return record;
    })();

    this.reviewedStatsByReviewId.delete(saved.id);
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
    const saved = this.loadReviewRecord(reviewId, true);
    if (!saved) return null;
    return saved.classifierVersion === CLASSIFIER_VERSION ? saved : this.regradeReview(reviewId);
  }

  private loadReviewRecord(reviewId: number, skipRegradeCompute = false): SavedReviewRecord | null {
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

    const rawPositions: PositionAnalysisRecord[] = posRows.map((row) => {
      const bestScore = JSON.parse(row.best_score) as Score;
      return {
        ply: row.ply,
        fen: row.fen,
        moveUci: row.move_uci,
        bestScore,
        bestPv: JSON.parse(row.best_pv) as string[],
        secondScore: row.second_score ? (JSON.parse(row.second_score) as Score) : null,
        terminal: inferTerminalFromFen(row.fen, bestScore)
      };
    });

    const storedPositions = posRows.map((row, idx) => ({
      ...rawPositions[idx]!,
      classification: (row.class as MoveClass | null) ?? null,
      accuracy: row.accuracy
    }));

    let summary: SavedReviewRecord['summary'] | null = null;
    if (reviewRow.classifier_version === CLASSIFIER_VERSION && reviewRow.summary_json) {
      try {
        summary = JSON.parse(reviewRow.summary_json) as SavedReviewRecord['summary'];
      } catch {
        summary = null;
      }
    }

    if (!summary) {
      if (skipRegradeCompute && reviewRow.classifier_version !== CLASSIFIER_VERSION) {
        // Caller will immediately regrade; avoid running gradeGamePositions twice.
        summary = {
          eco: gameRow.eco,
          opening: gameRow.opening,
          white: {
            accuracy: reviewRow.white_acc,
            eloEstimate: null,
            moveCount: reviewRow.white_moves ?? 0,
            phaseAccuracy: { opening: null, middlegame: null, endgame: null },
            counts: createEmptyMoveClassCounts()
          },
          black: {
            accuracy: reviewRow.black_acc,
            eloEstimate: null,
            moveCount: reviewRow.black_moves ?? 0,
            phaseAccuracy: { opening: null, middlegame: null, endgame: null },
            counts: createEmptyMoveClassCounts()
          }
        };
      } else {
        summary = gradeGamePositions(rawPositions, extractPgnEloRatings(gameRow.pgn)).summary;
        if (reviewRow.classifier_version === CLASSIFIER_VERSION) {
          this.db
            .prepare(
              'UPDATE reviews SET summary_json = ?, white_moves = ?, black_moves = ? WHERE id = ?'
            )
            .run(JSON.stringify(summary), summary.white.moveCount, summary.black.moveCount, reviewId);
        }
      }
    }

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
    const existing = this.loadReviewRecord(reviewId, true);
    if (!existing) return null;

    const { gradedPositions, summary } = gradeGamePositions(
      existing.positions,
      extractPgnEloRatings(existing.game.pgn)
    );

    this.db.transaction(() => {
      this.db
        .prepare(
          'UPDATE reviews SET classifier_version = ?, white_acc = ?, black_acc = ?, summary_json = ?, white_moves = ?, black_moves = ? WHERE id = ?'
        )
        .run(
          CLASSIFIER_VERSION,
          summary.white.accuracy,
          summary.black.accuracy,
          JSON.stringify(summary),
          summary.white.moveCount,
          summary.black.moveCount,
          reviewId
        );

      const updatePos = this.db.prepare(
        'UPDATE positions SET class = ?, accuracy = ? WHERE review_id = ? AND ply = ?'
      );
      for (const pos of gradedPositions) {
        updatePos.run(pos.classification, pos.accuracy, reviewId, pos.ply);
      }
    })();

    this.reviewedStatsByReviewId.delete(reviewId);
    return {
      ...existing,
      classifierVersion: CLASSIFIER_VERSION,
      whiteAcc: summary.white.accuracy,
      blackAcc: summary.black.accuracy,
      summary,
      positions: gradedPositions
    };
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
      `INSERT INTO games (source, source_id, pgn, white, black, result, eco, opening, played_at, game_hash, source_game_url, white_elo, black_elo, time_control, review_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
    );
    const selectByIdStmt = this.db.prepare('SELECT * FROM games WHERE id = ?');

    const seenHashesInBatch = new Set<string>();
    const seenUrlsInBatch = new Set<string>();

    this.db.transaction(() => {
      for (const item of items) {
        const gameHash = computeGameHash({
          white: item.white,
          black: item.black,
          date: item.playedAt || null,
          result: item.result,
          pgn: item.pgn,
          canonicalMovetext: item.canonicalMovetext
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

        const ratings = extractPgnEloRatings(item.pgn);
        const timeControl = classifyTimeControl(item.pgn);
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
          sourceGameUrl,
          ratings.white,
          ratings.black,
          timeControl
        );
        const newId = Number(info.lastInsertRowid);
        const insertedRow = selectByIdStmt.get(newId) as GameDbRow;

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
           g.id, g.source, g.source_id, g.white, g.black, g.result, g.eco, g.opening, g.played_at,
           g.source_game_url, g.review_status, g.review_depth, g.reviewed_at, g.review_error,
           g.white_elo, g.black_elo, g.time_control,
           r.id AS latest_review_id, r.white_acc, r.black_acc, r.white_moves, r.black_moves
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
      source_game_url: string | null;
      review_status: string | null;
      review_depth: number | null;
      reviewed_at: string | null;
      review_error: string | null;
      white_elo: number | null;
      black_elo: number | null;
      time_control: string | null;
      latest_review_id: number | null;
      white_acc: number | null;
      black_acc: number | null;
      white_moves: number | null;
      black_moves: number | null;
    }>;

    return rows.map((row) => {
      const ratings = { white: row.white_elo ?? null, black: row.black_elo ?? null };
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
      const rawTc = row.time_control;
      const timeControl =
        rawTc === 'bullet' ||
        rawTc === 'blitz' ||
        rawTc === 'rapid' ||
        rawTc === 'classical' ||
        rawTc === 'unknown'
          ? rawTc
          : 'unknown';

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
        timeControl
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
    const deletedReviewIds = this.db.transaction(() => {
      const reviewIds = this.db
        .prepare('SELECT id FROM reviews WHERE game_id = ?')
        .all(gameId) as Array<{ id: number }>;
      const result = this.db.prepare('DELETE FROM games WHERE id = ?').run(gameId);
      return result.changes === 1 ? reviewIds.map((r) => r.id) : null;
    })();
    if (deletedReviewIds === null) return false;
    for (const rid of deletedReviewIds) {
      this.reviewedStatsByReviewId.delete(rid);
    }
    return true;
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
   * Fast per-review cached loader for Overall Player Stats.
   * Reads stored classifications, accuracies, and scores directly without instantiating chess.js.
   */
  getReviewedGamesForStats(): ReviewedGameStatsInput[] {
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

    const activeReviewIds = new Set<number>();
    for (const row of rows) activeReviewIds.add(row.review_id);
    for (const cachedId of this.reviewedStatsByReviewId.keys()) {
      if (!activeReviewIds.has(cachedId)) {
        this.reviewedStatsByReviewId.delete(cachedId);
      }
    }

    const posStmt = this.db.prepare(
      'SELECT ply, fen, best_score, class, accuracy FROM positions WHERE review_id = ? ORDER BY ply ASC'
    );

    const results: ReviewedGameStatsInput[] = [];

    for (const row of rows) {
      const cached = this.reviewedStatsByReviewId.get(row.review_id);
      if (cached) {
        results.push(cached);
        continue;
      }

      const posRows = posStmt.all(row.review_id) as Array<{
        ply: number;
        fen: string;
        best_score: string;
        class: string | null;
        accuracy: number | null;
      }>;

      const parsedScores: Score[] = new Array(posRows.length);
      const whiteWinProbsByPly: number[] = new Array(posRows.length);
      for (let i = 0; i < posRows.length; i++) {
        const p = posRows[i]!;
        let score: Score;
        try {
          score = JSON.parse(p.best_score) as Score;
        } catch {
          score = { cp: 0 };
        }
        parsedScores[i] = score;
        const terminal = inferTerminalFast(p.fen, score);
        whiteWinProbsByPly[i] = scoreToWhiteWinProb(score, terminal);
      }

      const emptyPhaseCounts = () => ({
        opening: { moves: 0, blunders: 0, mistakes: 0, misses: 0, cpLossSum: 0, cpLossCount: 0 },
        middlegame: { moves: 0, blunders: 0, mistakes: 0, misses: 0, cpLossSum: 0, cpLossCount: 0 },
        endgame: { moves: 0, blunders: 0, mistakes: 0, misses: 0, cpLossSum: 0, cpLossCount: 0 }
      });

      const emptyPhaseBuckets = (): Record<GamePhase, Array<{ plyIndex: number; accuracy: number }>> => ({
        opening: [],
        middlegame: [],
        endgame: []
      });

      const whitePhaseCounts = emptyPhaseCounts();
      const blackPhaseCounts = emptyPhaseCounts();
      const whitePhaseBuckets = emptyPhaseBuckets();
      const blackPhaseBuckets = emptyPhaseBuckets();
      const whiteCounts = createEmptyMoveClassCounts();
      const blackCounts = createEmptyMoveClassCounts();
      let whiteMoveCount = 0;
      let blackMoveCount = 0;

      let eco = row.eco;
      let opening = row.opening;
      const needOpeningLookup = !eco && !opening;

      for (let i = 1; i < posRows.length; i++) {
        const before = posRows[i - 1]!;
        const curr = posRows[i]!;
        const beforeScore = parsedScores[i - 1]!;
        const afterScore = parsedScores[i]!;
        const isWhiteMove = curr.ply % 2 === 1;
        const phase: GamePhase = getGamePhase(before.fen, curr.ply);
        const cls = (curr.class as MoveClass | null) ?? null;
        const acc = typeof curr.accuracy === 'number' && Number.isFinite(curr.accuracy) ? curr.accuracy : 0;

        if (needOpeningLookup && curr.ply <= 32) {
          const hit = lookupOpeningByFen(curr.fen);
          if (hit) {
            eco = hit.eco;
            opening = hit.name;
          }
        }

        const targetCounts = isWhiteMove ? whiteCounts : blackCounts;
        const targetPhase = isWhiteMove ? whitePhaseCounts[phase] : blackPhaseCounts[phase];
        const targetBucket = isWhiteMove ? whitePhaseBuckets[phase] : blackPhaseBuckets[phase];
        targetPhase.moves += 1;
        targetBucket.push({ plyIndex: curr.ply, accuracy: acc });

        if (isWhiteMove) whiteMoveCount++;
        else blackMoveCount++;

        if (cls && cls in targetCounts) {
          targetCounts[cls] += 1;
          if (cls === 'blunder') targetPhase.blunders += 1;
          else if (cls === 'mistake') targetPhase.mistakes += 1;
          else if (cls === 'miss') targetPhase.misses += 1;
        }

        if ('cp' in beforeScore && 'cp' in afterScore) {
          const loss = isWhiteMove
            ? Math.max(0, beforeScore.cp - afterScore.cp)
            : Math.max(0, afterScore.cp - beforeScore.cp);
          targetPhase.cpLossSum += Math.min(1000, loss);
          targetPhase.cpLossCount += 1;
        }
      }

      const ratings = extractPgnEloRatings(row.pgn);
      const totalGameMoves = Math.ceil((whiteMoveCount + blackMoveCount) / 2);

      const phaseAcc = (bucket: ReadonlyArray<{ plyIndex: number; accuracy: number }>): number | null => {
        if (bucket.length === 0) return null;
        return computeGameAccuracy(whiteWinProbsByPly, bucket);
      };

      const item: ReviewedGameStatsInput = {
        gameId: row.game_id,
        reviewId: row.review_id,
        white: row.white,
        black: row.black,
        result: row.result,
        eco,
        opening: opening || 'Unclassified Opening',
        playedAt: row.played_at,
        timeControl: classifyTimeControl(row.pgn),
        whiteAcc: row.white_acc,
        blackAcc: row.black_acc,
        whiteMoveCount,
        blackMoveCount,
        whiteEloEstimate: estimateElo(row.white_acc, whiteMoveCount, {
          playerElo: ratings.white,
          opponentElo: ratings.black,
          totalGameMoves,
          opponentAccuracy: row.black_acc
        }),
        blackEloEstimate: estimateElo(row.black_acc, blackMoveCount, {
          playerElo: ratings.black,
          opponentElo: ratings.white,
          totalGameMoves,
          opponentAccuracy: row.white_acc
        }),
        whiteCounts,
        blackCounts,
        whitePhaseAcc: {
          opening: phaseAcc(whitePhaseBuckets.opening),
          middlegame: phaseAcc(whitePhaseBuckets.middlegame),
          endgame: phaseAcc(whitePhaseBuckets.endgame)
        },
        blackPhaseAcc: {
          opening: phaseAcc(blackPhaseBuckets.opening),
          middlegame: phaseAcc(blackPhaseBuckets.middlegame),
          endgame: phaseAcc(blackPhaseBuckets.endgame)
        },
        whitePhaseCounts,
        blackPhaseCounts
      };

      this.reviewedStatsByReviewId.set(row.review_id, item);
      results.push(item);
    }

    return results;
  }

  /**
   * Lightweight game coverage query for Overall Player Stats (avoids position COUNT subqueries).
   */
  listGamesForStatsCoverage(): Array<{
    id: number;
    white: string;
    black: string;
    result: string;
    playedAt: string;
    timeControl: ReturnType<typeof classifyTimeControl>;
    reviewStatus: ReviewStatus;
  }> {
    const rows = this.db
      .prepare('SELECT id, white, black, result, played_at, time_control, review_status FROM games ORDER BY id DESC')
      .all() as Array<{
      id: number;
      white: string;
      black: string;
      result: string;
      played_at: string;
      time_control: string | null;
      review_status: string | null;
    }>;

    return rows.map((row) => ({
      id: row.id,
      white: row.white,
      black: row.black,
      result: row.result,
      playedAt: row.played_at,
      timeControl:
        row.time_control === 'bullet' ||
        row.time_control === 'blitz' ||
        row.time_control === 'rapid' ||
        row.time_control === 'classical' ||
        row.time_control === 'unknown'
          ? row.time_control
          : 'unknown',
      reviewStatus:
        row.review_status === 'pending' ||
        row.review_status === 'reviewing' ||
        row.review_status === 'complete' ||
        row.review_status === 'error'
          ? row.review_status
          : 'pending'
    }));
  }

  close(): void {
    this.db.close();
  }
}
