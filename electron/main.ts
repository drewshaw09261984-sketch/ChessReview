import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, session } from 'electron';
import { PROD_CSP } from '../shared/csp';
import { validatePositionInput } from '../shared/fenValidation';
import { detectGameOpening } from '../shared/openings';
import {
  IPC_CHANNELS,
  type AnalyzeAck,
  type AnalyzeRequest,
  type DrillEvaluateRequest,
  type DrillEvaluateResponse,
  type ReviewCompleteMeta,
  type StartReviewAck,
  type StartReviewRequest
} from '../shared/ipc';
import { computePlayerStats } from '../shared/playerStats';
import { evaluateRetryMoveWithScores } from '../shared/retryDrill';
import {
  DEFAULT_APPEARANCE_SETTINGS,
  isAppThemeId,
  isBoardThemeId,
  isPieceStyleId,
  MOVE_CLASS_META,
  REVIEW_PRESET_NODES,
  type AnalysisSnapshot,
  type AppSettings,
  type AppThemeId,
  type AutoReviewQueueStatus,
  type BoardThemeId,
  type DbStatus,
  type DiagnosticsState,
  type GameRecord,
  type ImportResult,
  type LibraryGameItem,
  type MoveClass,
  type PieceStyleId,
  type PlayerSettings,
  type PlayerStatsSnapshot,
  type ReviewPreset,
  type ReviewProgressEvent,
  type SavedReviewListItem,
  type SavedReviewRecord,
  type Score,
  type StatsColorFilter,
  type StatsFilter,
  type StatsTimeControlFilter,
  type StatsTimeRange,
  type TerminalState
} from '../shared/types';
import { AppDatabase } from './db/database';
import { AutoReviewQueue } from './engine/autoReviewQueue';
import { discoverEngineBinary } from './engine/discovery';
import { defaultThreadCount, LiveEngineController } from './engine/live';
import { parsePgnForReview, ReviewCancelledError, ReviewPool } from './engine/reviewPool';
import { fetchChessComGames } from './import/chessCom';
import { SerializedImportHttpClient } from './import/httpClient';
import { fetchLichessGames } from './import/lichess';
import { parsePgnOrFenBulk } from './import/pgnFen';

const MAX_FEN_LENGTH = 256;
const MAX_MOVES_LENGTH = 1024;
const MAX_UCI_MOVE_LENGTH = 8;
const MAX_PGN_LENGTH = 512 * 1024;
const MAX_ALIASES = 50;
const MAX_ALIAS_LENGTH = 80;
const MAX_CORES = Math.max(1, os.cpus().length || 16);
const UCI_MOVE_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

let mainWindow: BrowserWindow | null = null;
let liveController: LiveEngineController | null = null;
let reviewPool: ReviewPool | null = null;
let autoReviewQueue: AutoReviewQueue | null = null;
let appDb: AppDatabase | null = null;
let importClient: SerializedImportHttpClient | null = null;
let lastDbStatus: DbStatus | null = null;

function getOverridePathFile(): string {
  return path.join(app.getPath('userData'), 'engine-override.json');
}

function readCustomEnginePath(): string | null {
  const fromDb = appDb?.getSetting('engine_binary_path');
  if (fromDb) return fromDb;

  try {
    const raw = fs.readFileSync(getOverridePathFile(), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === 'object' &&
      'binaryPath' in parsed &&
      typeof parsed.binaryPath === 'string'
    ) {
      appDb?.setSetting('engine_binary_path', parsed.binaryPath);
      return parsed.binaryPath;
    }
  } catch {
    // No override configured yet.
  }
  return null;
}

function writeCustomEnginePath(binaryPath: string): void {
  appDb?.setSetting('engine_binary_path', binaryPath);
}

function getDiagnosticsState(): DiagnosticsState {
  if (!liveController) {
    return {
      engine: {
        idName: null,
        idAuthor: null,
        evalFile: null,
        binaryPath: null,
        source: 'none'
      },
      status: 'uninitialized',
      engineError: null,
      threads: 1,
      maxThreads: MAX_CORES,
      hashMb: 128,
      db: lastDbStatus
    };
  }
  return {
    ...liveController.getDiagnosticsBase(),
    db: lastDbStatus
  };
}

function broadcastToRenderer(channel: string, ...args: unknown[]): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, ...args);
  }
}

function isValidScore(value: unknown): value is Score {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  if ('cp' in obj && !('mate' in obj)) {
    return typeof obj.cp === 'number' && Number.isFinite(obj.cp) && Math.abs(obj.cp) <= 1_000_000;
  }
  if ('mate' in obj && !('cp' in obj)) {
    return typeof obj.mate === 'number' && Number.isSafeInteger(obj.mate) && Math.abs(obj.mate) <= 1000;
  }
  return false;
}

function isValidTerminalState(value: unknown): value is TerminalState | null {
  if (value === null) return true;
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  const validOutcome =
    obj.outcome === 'checkmate' || obj.outcome === 'stalemate' || obj.outcome === 'draw';
  const validWinner = obj.winner === 'w' || obj.winner === 'b' || obj.winner === null;
  return validOutcome && validWinner;
}

function isMoveClass(value: unknown): value is MoveClass {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(MOVE_CLASS_META, value);
}

function validateDrillEvaluatePayload(raw: unknown): DrillEvaluateRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.fenBefore !== 'string' || obj.fenBefore.length === 0 || obj.fenBefore.length > MAX_FEN_LENGTH) {
    return null;
  }
  if (typeof obj.attemptUci !== 'string' || !UCI_MOVE_RE.test(obj.attemptUci)) {
    return null;
  }
  if (obj.moverColor !== 'w' && obj.moverColor !== 'b') {
    return null;
  }
  if (typeof obj.actualMoveUci !== 'string' || obj.actualMoveUci.length > MAX_UCI_MOVE_LENGTH) {
    return null;
  }
  if (typeof obj.actualMoveSan !== 'string' || obj.actualMoveSan.length > 32) {
    return null;
  }
  if (!isMoveClass(obj.classification)) {
    return null;
  }
  if (!isValidScore(obj.beforeScore)) {
    return null;
  }
  if (!isValidTerminalState(obj.beforeTerminal)) {
    return null;
  }
  if (!Array.isArray(obj.bestPv) || obj.bestPv.length > 128) {
    return null;
  }
  const cleanPv: string[] = [];
  for (const m of obj.bestPv) {
    if (typeof m !== 'string' || m.length > MAX_UCI_MOVE_LENGTH) {
      return null;
    }
    cleanPv.push(m);
  }
  if (typeof obj.bestSan !== 'string' || obj.bestSan.length > 32) {
    return null;
  }
  if (obj.secondScore !== null && !isValidScore(obj.secondScore)) {
    return null;
  }

  return {
    fenBefore: obj.fenBefore,
    attemptUci: obj.attemptUci,
    moverColor: obj.moverColor,
    actualMoveUci: obj.actualMoveUci,
    actualMoveSan: obj.actualMoveSan,
    classification: obj.classification,
    beforeScore: obj.beforeScore,
    beforeTerminal: obj.beforeTerminal,
    bestPv: cleanPv,
    bestSan: obj.bestSan,
    secondScore: obj.secondScore
  };
}

function validateAnalyzePayload(raw: unknown): AnalyzeRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  if (
    typeof obj.requestId !== 'number' ||
    !Number.isSafeInteger(obj.requestId) ||
    obj.requestId < 1
  ) {
    return null;
  }

  if (typeof obj.fen !== 'string' || obj.fen.length > MAX_FEN_LENGTH) {
    return null;
  }

  let moves: string[] | undefined;
  if (obj.moves !== undefined) {
    if (!Array.isArray(obj.moves) || obj.moves.length > MAX_MOVES_LENGTH) {
      return null;
    }
    const cleanMoves: string[] = [];
    for (const item of obj.moves) {
      if (typeof item !== 'string' || item.length > MAX_UCI_MOVE_LENGTH) {
        return null;
      }
      cleanMoves.push(item);
    }
    moves = cleanMoves;
  }

  return {
    requestId: obj.requestId,
    fen: obj.fen,
    moves
  };
}

function isReviewPreset(value: unknown): value is ReviewPreset {
  return value === 'fast' || value === 'standard' || value === 'deep';
}

function validateStartReviewPayload(raw: unknown): StartReviewRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  if (
    typeof obj.reviewRequestId !== 'number' ||
    !Number.isSafeInteger(obj.reviewRequestId) ||
    obj.reviewRequestId < 1
  ) {
    return null;
  }
  if (typeof obj.pgn !== 'string' || obj.pgn.trim().length === 0 || obj.pgn.length > MAX_PGN_LENGTH) {
    return null;
  }
  if (!isReviewPreset(obj.preset)) {
    return null;
  }

  const source = typeof obj.source === 'string' && obj.source.length <= 64 ? obj.source : undefined;
  const sourceId =
    typeof obj.sourceId === 'string' && obj.sourceId.length <= 256 ? obj.sourceId : undefined;
  let gameId: number | undefined;
  if (obj.gameId !== undefined) {
    if (
      typeof obj.gameId !== 'number' ||
      !Number.isSafeInteger(obj.gameId) ||
      obj.gameId < 1
    ) {
      return null;
    }
    gameId = obj.gameId;
  }

  return {
    reviewRequestId: obj.reviewRequestId,
    pgn: obj.pgn,
    preset: obj.preset,
    gameId,
    source,
    sourceId
  };
}

function initializeServices(): void {
  appDb = new AppDatabase(app.getPath('userData'));
  lastDbStatus = appDb.runHealthCheck();
  importClient = new SerializedImportHttpClient();
  reviewPool = new ReviewPool({ keepWarmMs: 25_000 });

  const initialSettings = appDb.getAppSettings(defaultThreadCount());

  liveController = new LiveEngineController(
    {
      onAnalysisUpdate: (snapshot: AnalysisSnapshot) => {
        broadcastToRenderer(IPC_CHANNELS.ENGINE_ON_ANALYSIS_UPDATE, snapshot);
      },
      onDiagnosticsUpdate: (state: DiagnosticsState) => {
        if (state.engine.binaryPath && state.engine.idName) {
          autoReviewQueue?.setEngineBinary(state.engine.binaryPath, state.engine.idName);
        }
        broadcastToRenderer(IPC_CHANNELS.ENGINE_ON_DIAGNOSTICS_UPDATE, {
          ...state,
          db: lastDbStatus
        });
      }
    },
    {
      threads: initialSettings.threads,
      hashMb: initialSettings.hashMb
    }
  );

  autoReviewQueue = new AutoReviewQueue(appDb, {
    onStatusChange: (status: AutoReviewQueueStatus) => {
      broadcastToRenderer(IPC_CHANNELS.AUTO_REVIEW_ON_STATUS, status);
    },
    onGameReviewed: (saved: SavedReviewRecord) => {
      if (lastDbStatus && appDb) {
        lastDbStatus = { ...lastDbStatus, rowCount: appDb.getReviewCount() };
      }
      broadcastToRenderer(IPC_CHANNELS.ENGINE_ON_DIAGNOSTICS_UPDATE, getDiagnosticsState());
      const meta: ReviewCompleteMeta = { origin: 'auto' };
      broadcastToRenderer(IPC_CHANNELS.REVIEW_ON_COMPLETE, saved, meta);
    }
  });

  const discovery = discoverEngineBinary({
    isPackaged: app.isPackaged,
    appRoot: app.getAppPath(),
    resourcesPath: process.resourcesPath,
    customPath: readCustomEnginePath()
  });

  if (discovery.binaryPath && discovery.source !== 'none') {
    liveController.startBinary(discovery.binaryPath, discovery.source);
    autoReviewQueue.setEngineBinary(discovery.binaryPath);
  } else {
    liveController.markMissing();
  }

  autoReviewQueue.bootstrapFromDb();
}

function registerIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.DIAGNOSTICS_GET_STATE, (): DiagnosticsState => {
    return getDiagnosticsState();
  });

  ipcMain.handle(IPC_CHANNELS.DIAGNOSTICS_RUN_DB_CHECK, (): DbStatus => {
    if (!appDb) {
      appDb = new AppDatabase(app.getPath('userData'));
    }
    lastDbStatus = appDb.runHealthCheck();
    broadcastToRenderer(IPC_CHANNELS.ENGINE_ON_DIAGNOSTICS_UPDATE, getDiagnosticsState());
    return lastDbStatus;
  });

  ipcMain.handle(IPC_CHANNELS.ENGINE_ANALYZE, (_event, rawPayload: unknown): AnalyzeAck => {
    const req = validateAnalyzePayload(rawPayload);
    if (!req) {
      return {
        accepted: false,
        requestId: 0,
        error: 'Invalid analysis request payload.'
      };
    }
    if (!liveController) {
      return {
        accepted: false,
        requestId: req.requestId,
        error: 'Engine controller is not initialized.'
      };
    }
    autoReviewQueue?.yieldForLiveActivity();
    return liveController.analyze(req);
  });

  ipcMain.handle(IPC_CHANNELS.ENGINE_STOP, (): void => {
    liveController?.stop();
  });

  ipcMain.handle(IPC_CHANNELS.ENGINE_RESTART, (): DiagnosticsState => {
    if (liveController) {
      const currentPath = liveController.getIdentity().binaryPath;
      if (currentPath) {
        liveController.restart();
      } else {
        const discovery = discoverEngineBinary({
          isPackaged: app.isPackaged,
          appRoot: app.getAppPath(),
          resourcesPath: process.resourcesPath,
          customPath: readCustomEnginePath()
        });
        if (discovery.binaryPath && discovery.source !== 'none') {
          liveController.startBinary(discovery.binaryPath, discovery.source);
        } else {
          liveController.markMissing();
        }
      }
    }
    return getDiagnosticsState();
  });

  ipcMain.handle(IPC_CHANNELS.ENGINE_SELECT_BINARY, async (): Promise<DiagnosticsState> => {
    const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    const filters =
      process.platform === 'win32'
        ? [{ name: 'Stockfish Executable', extensions: ['exe'] }]
        : [{ name: 'Executable', extensions: ['*'] }];

    const result = parent
      ? await dialog.showOpenDialog(parent, {
          title: 'Select Stockfish Binary',
          properties: ['openFile'],
          filters
        })
      : await dialog.showOpenDialog({
          title: 'Select Stockfish Binary',
          properties: ['openFile'],
          filters
        });

    if (!result.canceled && result.filePaths[0]) {
      const selected = result.filePaths[0];
      writeCustomEnginePath(selected);
      liveController?.startBinary(selected, 'custom');
      autoReviewQueue?.setEngineBinary(selected);
    }
    return getDiagnosticsState();
  });

  ipcMain.handle(IPC_CHANNELS.REVIEW_LIST, (): SavedReviewListItem[] => {
    return appDb ? appDb.listReviews() : [];
  });

  ipcMain.handle(IPC_CHANNELS.REVIEW_LOAD, (_event, rawId: unknown): SavedReviewRecord | null => {
    if (typeof rawId !== 'number' || !Number.isSafeInteger(rawId) || rawId < 1) {
      return null;
    }
    return appDb ? appDb.getReviewById(rawId) : null;
  });

  ipcMain.handle(IPC_CHANNELS.REVIEW_CANCEL, (): void => {
    reviewPool?.cancel();
  });

  ipcMain.handle(IPC_CHANNELS.REVIEW_START, async (_event, rawPayload: unknown): Promise<StartReviewAck> => {
    const req = validateStartReviewPayload(rawPayload);
    if (!req) {
      return {
        accepted: false,
        reviewRequestId: 0,
        error: 'Invalid review request payload.'
      };
    }

    if (!liveController || !reviewPool || !appDb) {
      return {
        accepted: false,
        reviewRequestId: req.reviewRequestId,
        error: 'Review services are not initialized.'
      };
    }

    if (reviewPool.isActive()) {
      return {
        accepted: false,
        reviewRequestId: req.reviewRequestId,
        error: 'A game review is already running.'
      };
    }

    const identity = liveController.getIdentity();
    const binaryPath = identity.binaryPath;
    if (!binaryPath) {
      return {
        accepted: false,
        reviewRequestId: req.reviewRequestId,
        error: 'Stockfish binary is missing. Select an engine binary in Diagnostics first.'
      };
    }

    let parsed;
    try {
      parsed = parsePgnForReview(req.pgn);
    } catch (err) {
      return {
        accepted: false,
        reviewRequestId: req.reviewRequestId,
        error: err instanceof Error ? err.message : 'Invalid PGN.'
      };
    }

    const nodes = REVIEW_PRESET_NODES[req.preset];
    const threads = appDb.getAppSettings(defaultThreadCount()).threads;
    const source = req.source ?? 'paste';
    const sourceId =
      req.sourceId ??
      createHash('sha256').update(parsed.pgn).digest('hex').slice(0, 24);

    await autoReviewQueue?.beginUserYieldAndWait();
    if (reviewPool.isActive()) {
      autoReviewQueue?.endUserYield();
      return {
        accepted: false,
        reviewRequestId: req.reviewRequestId,
        error: 'A game review is already running.'
      };
    }
    liveController.pause();

    const pool = reviewPool;
    const db = appDb;
    const engineName = identity.idName ?? 'Stockfish 19';
    const total = parsed.tasks.length;

    broadcastToRenderer(IPC_CHANNELS.REVIEW_ON_PROGRESS, {
      reviewRequestId: req.reviewRequestId,
      completed: 0,
      total,
      percent: 0,
      status: 'running'
    } satisfies ReviewProgressEvent);

    void pool
      .runReview({
        binaryPath,
        tasks: parsed.tasks,
        allMovesUci: parsed.allMovesUci,
        nodes,
        threads,
        onProgress: (prog) => {
          broadcastToRenderer(IPC_CHANNELS.REVIEW_ON_PROGRESS, {
            reviewRequestId: req.reviewRequestId,
            completed: prog.completed,
            total: prog.total,
            percent: prog.percent,
            status: 'running'
          } satisfies ReviewProgressEvent);
        }
      })
      .then((positions) => {
        const saved = db.saveReview({
          gameId: req.gameId,
          game: {
            source,
            sourceId,
            pgn: parsed.pgn,
            white: parsed.white,
            black: parsed.black,
            result: parsed.result,
            eco: '',
            opening: '',
            playedAt: parsed.playedAt
          },
          engine: engineName,
          nodes,
          positions
        });

        lastDbStatus = db.runHealthCheck();
        broadcastToRenderer(IPC_CHANNELS.ENGINE_ON_DIAGNOSTICS_UPDATE, getDiagnosticsState());
        broadcastToRenderer(IPC_CHANNELS.REVIEW_ON_PROGRESS, {
          reviewRequestId: req.reviewRequestId,
          completed: total,
          total,
          percent: 100,
          status: 'completed',
          savedReviewId: saved.id
        } satisfies ReviewProgressEvent);
        const meta: ReviewCompleteMeta = {
          origin: 'manual',
          reviewRequestId: req.reviewRequestId
        };
        broadcastToRenderer(IPC_CHANNELS.REVIEW_ON_COMPLETE, saved, meta);
      })
      .catch((err: unknown) => {
        if (err instanceof ReviewCancelledError) {
          broadcastToRenderer(IPC_CHANNELS.REVIEW_ON_PROGRESS, {
            reviewRequestId: req.reviewRequestId,
            completed: 0,
            total,
            percent: 0,
            status: 'cancelled'
          } satisfies ReviewProgressEvent);
          return;
        }
        broadcastToRenderer(IPC_CHANNELS.REVIEW_ON_PROGRESS, {
          reviewRequestId: req.reviewRequestId,
          completed: 0,
          total,
          percent: 0,
          status: 'error',
          error: err instanceof Error ? err.message : 'Review failed.'
        } satisfies ReviewProgressEvent);
      })
      .finally(() => {
        liveController?.resume();
        autoReviewQueue?.endUserYield();
      });

    return {
      accepted: true,
      reviewRequestId: req.reviewRequestId,
      error: null
    };
  });

  ipcMain.handle(IPC_CHANNELS.AUTO_REVIEW_GET_STATUS, (): AutoReviewQueueStatus => {
    return (
      autoReviewQueue?.getStatus() ?? {
        total: 0,
        completed: 0,
        pending: 0,
        errorCount: 0,
        activeGameId: null,
        paused: false,
        running: false,
        yieldedToUser: false
      }
    );
  });

  ipcMain.handle(
    IPC_CHANNELS.AUTO_REVIEW_SET_PAUSED,
    (_event, rawPaused: unknown): AutoReviewQueueStatus => {
      const paused = Boolean(rawPaused);
      autoReviewQueue?.setPaused(paused);
      return (
        autoReviewQueue?.getStatus() ?? {
          total: 0,
          completed: 0,
          pending: 0,
          errorCount: 0,
          activeGameId: null,
          paused,
          running: false,
          yieldedToUser: false
        }
      );
    }
  );

  ipcMain.handle(IPC_CHANNELS.AUTO_REVIEW_RETRY_FAILED, (): AutoReviewQueueStatus => {
    autoReviewQueue?.retryFailed();
    return (
      autoReviewQueue?.getStatus() ?? {
        total: 0,
        completed: 0,
        pending: 0,
        errorCount: 0,
        activeGameId: null,
        paused: false,
        running: false,
        yieldedToUser: false
      }
    );
  });

  ipcMain.handle(IPC_CHANNELS.PLAYER_SETTINGS_GET, (): PlayerSettings => {
    return appDb ? appDb.getPlayerSettings() : { primaryPlayer: null, playerAliases: [] };
  });

  ipcMain.handle(IPC_CHANNELS.PLAYER_SETTINGS_UPDATE, (_event, raw: unknown): PlayerSettings => {
    if (!appDb || !raw || typeof raw !== 'object') {
      return appDb ? appDb.getPlayerSettings() : { primaryPlayer: null, playerAliases: [] };
    }
    const obj = raw as Record<string, unknown>;
    const primaryPlayer =
      typeof obj.primaryPlayer === 'string' && obj.primaryPlayer.length <= MAX_ALIAS_LENGTH
        ? obj.primaryPlayer
        : null;
    const playerAliases = Array.isArray(obj.playerAliases)
      ? obj.playerAliases
          .filter((a): a is string => typeof a === 'string' && a.length <= MAX_ALIAS_LENGTH)
          .slice(0, MAX_ALIASES)
      : [];
    return appDb.savePlayerSettings({ primaryPlayer, playerAliases });
  });

  ipcMain.handle(IPC_CHANNELS.STATS_GET_SNAPSHOT, (_event, rawFilter: unknown): PlayerStatsSnapshot => {
    const db = appDb;
    const savedPlayer = db ? db.getPlayerSettings() : { primaryPlayer: null, playerAliases: [] };
    const obj = rawFilter && typeof rawFilter === 'object' ? (rawFilter as Record<string, unknown>) : {};

    const timeRange: StatsTimeRange =
      obj.timeRange === 'all' ||
      obj.timeRange === '30d' ||
      obj.timeRange === '7d' ||
      obj.timeRange === 'last10' ||
      obj.timeRange === 'last25' ||
      obj.timeRange === 'last50'
        ? obj.timeRange
        : 'all';
    const color: StatsColorFilter =
      obj.color === 'all' || obj.color === 'white' || obj.color === 'black' ? obj.color : 'all';
    const timeControl: StatsTimeControlFilter =
      obj.timeControl === 'all' ||
      obj.timeControl === 'bullet' ||
      obj.timeControl === 'blitz' ||
      obj.timeControl === 'rapid' ||
      obj.timeControl === 'classical'
        ? obj.timeControl
        : 'all';

    const player =
      obj.player === null
        ? null
        : typeof obj.player === 'string' && obj.player.length <= MAX_ALIAS_LENGTH
          ? obj.player
          : savedPlayer.primaryPlayer;
    const aliases = Array.isArray(obj.aliases)
      ? obj.aliases
          .filter((a): a is string => typeof a === 'string' && a.length <= MAX_ALIAS_LENGTH)
          .slice(0, MAX_ALIASES)
      : savedPlayer.playerAliases;

    const filter: StatsFilter = { player, aliases, timeRange, color, timeControl };
    if (!db) {
      return computePlayerStats([], [], filter);
    }

    const library = db.listGamesForStatsCoverage();
    const reviewed = db.getReviewedGamesForStats();
    return computePlayerStats(library, reviewed, filter);
  });

  ipcMain.handle(IPC_CHANNELS.IMPORT_PGN_OR_FEN, (_event, rawText: unknown): ImportResult => {
    if (typeof rawText !== 'string') {
      return {
        ok: false,
        kind: 'pgn',
        inserted: 0,
        updated: 0,
        importedCount: 0,
        skippedDuplicateCount: 0,
        failedCount: 0,
        importedGameIds: [],
        games: [],
        error: 'Invalid PGN/FEN input.'
      };
    }
    if (!appDb) {
      return {
        ok: false,
        kind: 'pgn',
        inserted: 0,
        updated: 0,
        importedCount: 0,
        skippedDuplicateCount: 0,
        failedCount: 0,
        importedGameIds: [],
        games: [],
        error: 'Database not initialized.'
      };
    }

    try {
      const parsed = parsePgnOrFenBulk(rawText);
      if (parsed.kind === 'fen') {
        return {
          ok: true,
          kind: 'fen',
          inserted: 0,
          updated: 0,
          importedCount: 0,
          skippedDuplicateCount: 0,
          failedCount: 0,
          importedGameIds: [],
          games: [],
          fen: parsed.fen,
          error: null
        };
      }
      const res = appDb.importGames(parsed.games);
      if (res.importedGameIds.length > 0) {
        autoReviewQueue?.enqueue(res.importedGameIds);
      }
      return {
        ok: true,
        kind: 'pgn',
        inserted: res.inserted,
        updated: res.updated,
        importedCount: res.importedCount,
        skippedDuplicateCount: res.skippedDuplicateCount,
        failedCount: parsed.failedCount + res.failedCount,
        importedGameIds: res.importedGameIds,
        games: res.games,
        error: null
      };
    } catch (err) {
      return {
        ok: false,
        kind: 'pgn',
        inserted: 0,
        updated: 0,
        importedCount: 0,
        skippedDuplicateCount: 0,
        failedCount: 1,
        importedGameIds: [],
        games: [],
        error: err instanceof Error ? err.message : 'Failed to parse PGN/FEN.'
      };
    }
  });

  ipcMain.handle(IPC_CHANNELS.IMPORT_BROWSE_PGN_FILE, async (): Promise<ImportResult | null> => {
    if (!appDb) {
      return {
        ok: false,
        kind: 'pgn',
        inserted: 0,
        updated: 0,
        importedCount: 0,
        skippedDuplicateCount: 0,
        failedCount: 0,
        importedGameIds: [],
        games: [],
        error: 'Database not initialized.'
      };
    }

    const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    const dialogOpts: Electron.OpenDialogOptions = {
      title: 'Select PGN File(s) to Import',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'PGN Chess Files', extensions: ['pgn', 'txt'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    };
    const result = parent
      ? await dialog.showOpenDialog(parent, dialogOpts)
      : await dialog.showOpenDialog(dialogOpts);

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    const combinedGames = [];
    let failedCount = 0;
    let firstError: string | null = null;
    let fenResult: string | undefined;

    for (const filePath of result.filePaths) {
      try {
        const rawText = fs.readFileSync(filePath, 'utf8');
        const parsed = parsePgnOrFenBulk(rawText);
        if (parsed.kind === 'fen') {
          if (result.filePaths.length === 1) {
            fenResult = parsed.fen;
          } else {
            failedCount++;
          }
        } else {
          combinedGames.push(...parsed.games);
          failedCount += parsed.failedCount;
        }
      } catch (err) {
        failedCount++;
        firstError ??= err instanceof Error ? err.message : `Failed to read "${path.basename(filePath)}".`;
      }
    }

    if (fenResult && combinedGames.length === 0) {
      return {
        ok: true,
        kind: 'fen',
        inserted: 0,
        updated: 0,
        importedCount: 0,
        skippedDuplicateCount: 0,
        failedCount: 0,
        importedGameIds: [],
        games: [],
        fen: fenResult,
        error: null
      };
    }

    if (combinedGames.length === 0) {
      return {
        ok: false,
        kind: 'pgn',
        inserted: 0,
        updated: 0,
        importedCount: 0,
        skippedDuplicateCount: 0,
        failedCount,
        importedGameIds: [],
        games: [],
        error: firstError ?? 'No valid PGN games found in the selected file(s).'
      };
    }

    const res = appDb.importGames(combinedGames);
    if (res.importedGameIds.length > 0) {
      autoReviewQueue?.enqueue(res.importedGameIds);
    }
    return {
      ok: true,
      kind: 'pgn',
      inserted: res.inserted,
      updated: res.updated,
      importedCount: res.importedCount,
      skippedDuplicateCount: res.skippedDuplicateCount,
      failedCount: failedCount + res.failedCount,
      importedGameIds: res.importedGameIds,
      games: res.games,
      error: null
    };
  });

  ipcMain.handle(IPC_CHANNELS.IMPORT_CHESS_COM, async (_event, rawParams: unknown): Promise<ImportResult> => {
    if (!rawParams || typeof rawParams !== 'object') {
      return {
        ok: false,
        kind: 'chesscom',
        inserted: 0,
        updated: 0,
        importedCount: 0,
        skippedDuplicateCount: 0,
        failedCount: 0,
        importedGameIds: [],
        games: [],
        error: 'Invalid request.'
      };
    }
    const obj = rawParams as Record<string, unknown>;
    const username = typeof obj.username === 'string' ? obj.username.trim() : '';
    const limit = typeof obj.limit === 'number' && Number.isFinite(obj.limit) ? obj.limit : 15;
    if (!username || !importClient || !appDb) {
      return {
        ok: false,
        kind: 'chesscom',
        inserted: 0,
        updated: 0,
        importedCount: 0,
        skippedDuplicateCount: 0,
        failedCount: 0,
        importedGameIds: [],
        games: [],
        error: 'Username is required.'
      };
    }

    try {
      const parsedGames = await fetchChessComGames(importClient, username, limit);
      if (parsedGames.length === 0) {
        return {
          ok: false,
          kind: 'chesscom',
          inserted: 0,
          updated: 0,
          importedCount: 0,
          skippedDuplicateCount: 0,
          failedCount: 0,
          importedGameIds: [],
          games: [],
          error: `No standard chess games found for "${username}".`
        };
      }
      const res = appDb.importGames(parsedGames);
      if (res.importedGameIds.length > 0) {
        autoReviewQueue?.enqueue(res.importedGameIds);
      }
      return {
        ok: true,
        kind: 'chesscom',
        inserted: res.inserted,
        updated: res.updated,
        importedCount: res.importedCount,
        skippedDuplicateCount: res.skippedDuplicateCount,
        failedCount: res.failedCount,
        importedGameIds: res.importedGameIds,
        games: res.games,
        error: null
      };
    } catch (err) {
      return {
        ok: false,
        kind: 'chesscom',
        inserted: 0,
        updated: 0,
        importedCount: 0,
        skippedDuplicateCount: 0,
        failedCount: 0,
        importedGameIds: [],
        games: [],
        error: err instanceof Error ? err.message : 'Chess.com import failed.'
      };
    }
  });

  ipcMain.handle(IPC_CHANNELS.IMPORT_LICHESS, async (_event, rawParams: unknown): Promise<ImportResult> => {
    if (!rawParams || typeof rawParams !== 'object') {
      return {
        ok: false,
        kind: 'lichess',
        inserted: 0,
        updated: 0,
        importedCount: 0,
        skippedDuplicateCount: 0,
        failedCount: 0,
        importedGameIds: [],
        games: [],
        error: 'Invalid request.'
      };
    }
    const obj = rawParams as Record<string, unknown>;
    const username = typeof obj.username === 'string' ? obj.username.trim() : '';
    const limit = typeof obj.limit === 'number' && Number.isFinite(obj.limit) ? obj.limit : 15;
    if (!username || !importClient || !appDb) {
      return {
        ok: false,
        kind: 'lichess',
        inserted: 0,
        updated: 0,
        importedCount: 0,
        skippedDuplicateCount: 0,
        failedCount: 0,
        importedGameIds: [],
        games: [],
        error: 'Username is required.'
      };
    }

    try {
      const parsedGames = await fetchLichessGames(importClient, username, limit);
      if (parsedGames.length === 0) {
        return {
          ok: false,
          kind: 'lichess',
          inserted: 0,
          updated: 0,
          importedCount: 0,
          skippedDuplicateCount: 0,
          failedCount: 0,
          importedGameIds: [],
          games: [],
          error: `No standard chess games found for "${username}".`
        };
      }
      const res = appDb.importGames(parsedGames);
      if (res.importedGameIds.length > 0) {
        autoReviewQueue?.enqueue(res.importedGameIds);
      }
      return {
        ok: true,
        kind: 'lichess',
        inserted: res.inserted,
        updated: res.updated,
        importedCount: res.importedCount,
        skippedDuplicateCount: res.skippedDuplicateCount,
        failedCount: res.failedCount,
        importedGameIds: res.importedGameIds,
        games: res.games,
        error: null
      };
    } catch (err) {
      return {
        ok: false,
        kind: 'lichess',
        inserted: 0,
        updated: 0,
        importedCount: 0,
        skippedDuplicateCount: 0,
        failedCount: 0,
        importedGameIds: [],
        games: [],
        error: err instanceof Error ? err.message : 'Lichess import failed.'
      };
    }
  });

  ipcMain.handle(IPC_CHANNELS.LIBRARY_LIST_GAMES, (): LibraryGameItem[] => {
    return appDb ? appDb.listLibraryGames() : [];
  });

  ipcMain.handle(
    IPC_CHANNELS.LIBRARY_LOAD_GAME,
    (_event, rawId: unknown): { game: GameRecord; latestReview: SavedReviewRecord | null } | null => {
      if (typeof rawId !== 'number' || !Number.isSafeInteger(rawId) || rawId < 1) {
        return null;
      }
      return appDb ? appDb.loadGameWithLatestReview(rawId) : null;
    }
  );

  ipcMain.handle(IPC_CHANNELS.LIBRARY_DELETE_GAME, (_event, rawId: unknown): boolean => {
    if (typeof rawId !== 'number' || !Number.isSafeInteger(rawId) || rawId < 1) {
      return false;
    }
    autoReviewQueue?.removeGame(rawId);
    return appDb ? appDb.deleteGame(rawId) : false;
  });

  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET, (): AppSettings => {
    const defThreads = defaultThreadCount();
    return appDb
      ? appDb.getAppSettings(defThreads)
      : {
          threads: defThreads,
          hashMb: 128,
          reviewPreset: 'fast',
          ...DEFAULT_APPEARANCE_SETTINGS
        };
  });

  ipcMain.handle(IPC_CHANNELS.SETTINGS_UPDATE, (_event, rawNext: unknown): AppSettings => {
    const defThreads = defaultThreadCount();
    const current = appDb
      ? appDb.getAppSettings(defThreads)
      : {
          threads: defThreads,
          hashMb: 128,
          reviewPreset: 'fast' as ReviewPreset,
          ...DEFAULT_APPEARANCE_SETTINGS
        };

    if (!rawNext || typeof rawNext !== 'object') {
      return current;
    }

    const obj = rawNext as Record<string, unknown>;
    const maxCores = Math.max(1, os.cpus().length || 16);

    const threads =
      typeof obj.threads === 'number' && Number.isFinite(obj.threads)
        ? Math.max(1, Math.min(maxCores, Math.floor(obj.threads)))
        : current.threads;

    const hashMb =
      typeof obj.hashMb === 'number' && Number.isFinite(obj.hashMb)
        ? Math.max(16, Math.min(4096, Math.floor(obj.hashMb)))
        : current.hashMb;

    const reviewPreset: ReviewPreset =
      obj.reviewPreset === 'fast' || obj.reviewPreset === 'standard' || obj.reviewPreset === 'deep'
        ? obj.reviewPreset
        : current.reviewPreset;

    const boardTheme: BoardThemeId = isBoardThemeId(obj.boardTheme)
      ? obj.boardTheme
      : current.boardTheme;

    const pieceStyle: PieceStyleId = isPieceStyleId(obj.pieceStyle)
      ? obj.pieceStyle
      : current.pieceStyle;

    const appTheme: AppThemeId = isAppThemeId(obj.appTheme)
      ? obj.appTheme
      : current.appTheme;

    const nextSettings: AppSettings = {
      threads,
      hashMb,
      reviewPreset,
      boardTheme,
      pieceStyle,
      appTheme
    };

    appDb?.saveAppSettings(nextSettings);
    liveController?.updateSettings({ threads, hashMb });
    return nextSettings;
  });

  ipcMain.handle(IPC_CHANNELS.OPENING_DETECT, (_event, rawFens: unknown): { eco: string; name: string } => {
    if (!Array.isArray(rawFens)) {
      return { eco: '', name: 'Unclassified Opening' };
    }
    const cleanFens: string[] = [];
    for (let i = 0; i < Math.min(rawFens.length, 33); i++) {
      const item = rawFens[i];
      if (typeof item !== 'string' || item.length > MAX_FEN_LENGTH) {
        return { eco: '', name: 'Unclassified Opening' };
      }
      cleanFens.push(item);
    }
    return detectGameOpening(cleanFens);
  });

  ipcMain.handle(
    IPC_CHANNELS.DRILL_EVALUATE_MOVE,
    async (_event, rawReq: unknown): Promise<DrillEvaluateResponse> => {
      const req = validateDrillEvaluatePayload(rawReq);
      if (!req) {
        return { accepted: false, delta: 100, reason: 'Invalid drill payload.' };
      }
      const validated = validatePositionInput(req.fenBefore, [req.attemptUci]);
      if (!validated.ok) {
        return { accepted: false, delta: 100, reason: validated.error };
      }

      if (req.bestPv[0] && req.attemptUci === req.bestPv[0]) {
        return { accepted: true, delta: 0, reason: `Best move (${req.bestSan})!` };
      }

      if (validated.terminal && validated.terminalScore) {
        return evaluateRetryMoveWithScores({
          target: {
            ply: 1,
            moverColor: req.moverColor,
            fenBefore: req.fenBefore,
            actualMoveUci: req.actualMoveUci,
            actualMoveSan: req.actualMoveSan,
            classification: req.classification,
            beforeScore: req.beforeScore,
            beforeTerminal: req.beforeTerminal,
            bestPv: req.bestPv,
            bestSan: req.bestSan,
            secondScore: req.secondScore
          },
          attemptUci: req.attemptUci,
          afterScore: validated.terminalScore,
          afterTerminal: validated.terminal
        });
      }

      const binaryPath = liveController?.getIdentity().binaryPath;
      if (!binaryPath || !reviewPool || reviewPool.isActive()) {
        return {
          accepted: false,
          delta: 100,
          reason: 'Engine is busy or missing — try playing the best move.'
        };
      }

      await autoReviewQueue?.beginUserYieldAndWait();
      if (reviewPool.isActive()) {
        autoReviewQueue?.endUserYield();
        return {
          accepted: false,
          delta: 100,
          reason: 'Engine is busy or missing — try playing the best move.'
        };
      }
      liveController?.pause();
      try {
        const [scored] = await reviewPool.runReview({
          binaryPath,
          tasks: [
            {
              ply: 1,
              startFen: validated.fen,
              movesSoFar: validated.moves,
              fen: validated.finalFen,
              moveUci: req.attemptUci,
              sideToMove: validated.sideToMove,
              terminal: null,
              terminalScore: null
            }
          ],
          nodes: 100_000,
          threads: 1
        });

        return evaluateRetryMoveWithScores({
          target: {
            ply: 1,
            moverColor: req.moverColor,
            fenBefore: req.fenBefore,
            actualMoveUci: req.actualMoveUci,
            actualMoveSan: req.actualMoveSan,
            classification: req.classification,
            beforeScore: req.beforeScore,
            beforeTerminal: req.beforeTerminal,
            bestPv: req.bestPv,
            bestSan: req.bestSan,
            secondScore: req.secondScore
          },
          attemptUci: req.attemptUci,
          afterScore: scored?.bestScore ?? { cp: 0 },
          afterTerminal: scored?.terminal ?? null
        });
      } finally {
        liveController?.resume();
        autoReviewQueue?.endUserYield();
      }
    }
  );
}

function configureSecurity(): void {
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  const devOrigin = devUrl ? new URL(devUrl).origin : null;

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const csp = devOrigin
      ? `default-src 'self' ${devOrigin}; script-src 'self' 'unsafe-inline' ${devOrigin}; style-src 'self' 'unsafe-inline' ${devOrigin}; img-src 'self' data: ${devOrigin}; connect-src 'self' ${devOrigin} ws://127.0.0.1:5173; object-src 'none'; base-uri 'self'; form-action 'none';`
      : PROD_CSP;

    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp]
      }
    });
  });

  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));

    contents.on('will-navigate', (event, targetUrl) => {
      if (devOrigin && targetUrl.startsWith(devOrigin)) {
        return;
      }
      event.preventDefault();
    });

    contents.on('will-attach-webview', (event) => {
      event.preventDefault();
    });
  });
}

function createMainWindow(): void {
  const preloadPath = path.join(__dirname, 'preload.js');

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 680,
    backgroundColor: '#060911',
    title: 'Chessin',
    icon: app.isPackaged
      ? path.join(process.resourcesPath, 'main_logo.png')
      : path.join(__dirname, '..', '..', 'src', 'assets', 'main_logo.png'),
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false
    }
  });

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    const indexHtml = path.join(__dirname, '..', '..', 'dist', 'index.html');
    void mainWindow.loadFile(indexHtml);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  configureSecurity();
  initializeServices();
  registerIpcHandlers();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  autoReviewQueue?.dispose();
  reviewPool?.dispose();
  liveController?.dispose();
  appDb?.close();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
