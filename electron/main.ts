import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, session } from 'electron';
import { validatePositionInput } from '../shared/fenValidation';
import {
  IPC_CHANNELS,
  type AnalyzeAck,
  type AnalyzeRequest,
  type DrillEvaluateRequest,
  type DrillEvaluateResponse,
  type StartReviewAck,
  type StartReviewRequest
} from '../shared/ipc';
import { evaluateRetryMoveWithScores } from '../shared/retryDrill';
import {
  REVIEW_PRESET_NODES,
  type AnalysisSnapshot,
  type AppSettings,
  type BoardThemeId,
  type DbStatus,
  type DiagnosticsState,
  type GameRecord,
  type ImportResult,
  type LibraryGameItem,
  type PieceStyleId,
  type ReviewPreset,
  type ReviewProgressEvent,
  type SavedReviewListItem,
  type SavedReviewRecord
} from '../shared/types';
import { AppDatabase } from './db/database';
import { discoverEngineBinary } from './engine/discovery';
import { defaultThreadCount, LiveEngineController } from './engine/live';
import { parsePgnForReview, ReviewCancelledError, ReviewPool } from './engine/reviewPool';
import { fetchChessComGames } from './import/chessCom';
import { SerializedImportHttpClient } from './import/httpClient';
import { fetchLichessGames } from './import/lichess';
import { parsePgnOrFenPaste } from './import/pgnFen';

const MAX_FEN_LENGTH = 256;
const MAX_MOVES_LENGTH = 1024;
const MAX_UCI_MOVE_LENGTH = 8;
const MAX_PGN_LENGTH = 200_000;

const PROD_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none';";

let mainWindow: BrowserWindow | null = null;
let liveController: LiveEngineController | null = null;
let reviewPool: ReviewPool | null = null;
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
      hashMb: 128,
      db: lastDbStatus
    };
  }
  return {
    ...liveController.getDiagnosticsBase(),
    db: lastDbStatus
  };
}

function broadcastToRenderer<T>(channel: string, payload: T): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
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

  return {
    reviewRequestId: obj.reviewRequestId,
    pgn: obj.pgn,
    preset: obj.preset,
    source,
    sourceId
  };
}

function initializeServices(): void {
  appDb = new AppDatabase(app.getPath('userData'));
  lastDbStatus = appDb.runHealthCheck();
  importClient = new SerializedImportHttpClient();
  reviewPool = new ReviewPool();

  const initialSettings = appDb.getAppSettings(defaultThreadCount());

  liveController = new LiveEngineController(
    {
      onAnalysisUpdate: (snapshot: AnalysisSnapshot) => {
        broadcastToRenderer(IPC_CHANNELS.ENGINE_ON_ANALYSIS_UPDATE, snapshot);
      },
      onDiagnosticsUpdate: (state: DiagnosticsState) => {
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

  ipcMain.handle(IPC_CHANNELS.REVIEW_START, (_event, rawPayload: unknown): StartReviewAck => {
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

    liveController.pause();

    const pool = reviewPool;
    const db = appDb;
    const engineName = identity.idName ?? 'Stockfish 19';
    const total = parsed.tasks.length;

    broadcastToRenderer<ReviewProgressEvent>(IPC_CHANNELS.REVIEW_ON_PROGRESS, {
      reviewRequestId: req.reviewRequestId,
      completed: 0,
      total,
      percent: 0,
      status: 'running'
    });

    void pool
      .runReview({
        binaryPath,
        tasks: parsed.tasks,
        nodes,
        threads,
        onProgress: (prog) => {
          broadcastToRenderer<ReviewProgressEvent>(IPC_CHANNELS.REVIEW_ON_PROGRESS, {
            reviewRequestId: req.reviewRequestId,
            completed: prog.completed,
            total: prog.total,
            percent: prog.percent,
            status: 'running'
          });
        }
      })
      .then((positions) => {
        const saved = db.saveReview({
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
        broadcastToRenderer<ReviewProgressEvent>(IPC_CHANNELS.REVIEW_ON_PROGRESS, {
          reviewRequestId: req.reviewRequestId,
          completed: total,
          total,
          percent: 100,
          status: 'completed',
          savedReviewId: saved.id
        });
        broadcastToRenderer<SavedReviewRecord>(IPC_CHANNELS.REVIEW_ON_COMPLETE, saved);
      })
      .catch((err: unknown) => {
        if (err instanceof ReviewCancelledError) {
          broadcastToRenderer<ReviewProgressEvent>(IPC_CHANNELS.REVIEW_ON_PROGRESS, {
            reviewRequestId: req.reviewRequestId,
            completed: 0,
            total,
            percent: 0,
            status: 'cancelled'
          });
          return;
        }
        broadcastToRenderer<ReviewProgressEvent>(IPC_CHANNELS.REVIEW_ON_PROGRESS, {
          reviewRequestId: req.reviewRequestId,
          completed: 0,
          total,
          percent: 0,
          status: 'error',
          error: err instanceof Error ? err.message : 'Review failed.'
        });
      })
      .finally(() => {
        liveController?.resume();
      });

    return {
      accepted: true,
      reviewRequestId: req.reviewRequestId,
      error: null
    };
  });

  ipcMain.handle(IPC_CHANNELS.IMPORT_PGN_OR_FEN, (_event, rawText: unknown): ImportResult => {
    if (typeof rawText !== 'string' || rawText.length > MAX_PGN_LENGTH) {
      return { ok: false, kind: 'pgn', inserted: 0, updated: 0, games: [], error: 'Invalid PGN/FEN input.' };
    }
    if (!appDb) {
      return { ok: false, kind: 'pgn', inserted: 0, updated: 0, games: [], error: 'Database not initialized.' };
    }

    try {
      const parsed = parsePgnOrFenPaste(rawText);
      if (parsed.kind === 'fen') {
        return {
          ok: true,
          kind: 'fen',
          inserted: 0,
          updated: 0,
          games: [],
          fen: parsed.fen,
          error: null
        };
      }
      const res = appDb.importGames([parsed.game]);
      return {
        ok: true,
        kind: 'pgn',
        inserted: res.inserted,
        updated: res.updated,
        games: res.games,
        error: null
      };
    } catch (err) {
      return {
        ok: false,
        kind: 'pgn',
        inserted: 0,
        updated: 0,
        games: [],
        error: err instanceof Error ? err.message : 'Failed to parse PGN/FEN.'
      };
    }
  });

  ipcMain.handle(IPC_CHANNELS.IMPORT_CHESS_COM, async (_event, rawParams: unknown): Promise<ImportResult> => {
    if (!rawParams || typeof rawParams !== 'object') {
      return { ok: false, kind: 'chesscom', inserted: 0, updated: 0, games: [], error: 'Invalid request.' };
    }
    const obj = rawParams as Record<string, unknown>;
    const username = typeof obj.username === 'string' ? obj.username.trim() : '';
    const limit = typeof obj.limit === 'number' && Number.isFinite(obj.limit) ? obj.limit : 15;
    if (!username || !importClient || !appDb) {
      return { ok: false, kind: 'chesscom', inserted: 0, updated: 0, games: [], error: 'Username is required.' };
    }

    try {
      const parsedGames = await fetchChessComGames(importClient, username, limit);
      if (parsedGames.length === 0) {
        return { ok: false, kind: 'chesscom', inserted: 0, updated: 0, games: [], error: `No standard chess games found for "${username}".` };
      }
      const res = appDb.importGames(parsedGames);
      return { ok: true, kind: 'chesscom', inserted: res.inserted, updated: res.updated, games: res.games, error: null };
    } catch (err) {
      return {
        ok: false,
        kind: 'chesscom',
        inserted: 0,
        updated: 0,
        games: [],
        error: err instanceof Error ? err.message : 'Chess.com import failed.'
      };
    }
  });

  ipcMain.handle(IPC_CHANNELS.IMPORT_LICHESS, async (_event, rawParams: unknown): Promise<ImportResult> => {
    if (!rawParams || typeof rawParams !== 'object') {
      return { ok: false, kind: 'lichess', inserted: 0, updated: 0, games: [], error: 'Invalid request.' };
    }
    const obj = rawParams as Record<string, unknown>;
    const username = typeof obj.username === 'string' ? obj.username.trim() : '';
    const limit = typeof obj.limit === 'number' && Number.isFinite(obj.limit) ? obj.limit : 15;
    if (!username || !importClient || !appDb) {
      return { ok: false, kind: 'lichess', inserted: 0, updated: 0, games: [], error: 'Username is required.' };
    }

    try {
      const parsedGames = await fetchLichessGames(importClient, username, limit);
      if (parsedGames.length === 0) {
        return { ok: false, kind: 'lichess', inserted: 0, updated: 0, games: [], error: `No standard chess games found for "${username}".` };
      }
      const res = appDb.importGames(parsedGames);
      return { ok: true, kind: 'lichess', inserted: res.inserted, updated: res.updated, games: res.games, error: null };
    } catch (err) {
      return {
        ok: false,
        kind: 'lichess',
        inserted: 0,
        updated: 0,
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
          boardTheme: 'slate_blue',
          pieceStyle: 'classic'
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
          boardTheme: 'slate_blue' as BoardThemeId,
          pieceStyle: 'classic' as PieceStyleId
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

    const boardTheme: BoardThemeId =
      obj.boardTheme === 'tournament_green' ||
      obj.boardTheme === 'walnut' ||
      obj.boardTheme === 'slate_blue' ||
      obj.boardTheme === 'midnight'
        ? obj.boardTheme
        : current.boardTheme;

    const pieceStyle: PieceStyleId =
      obj.pieceStyle === 'classic' ||
      obj.pieceStyle === 'tactical_cyan' ||
      obj.pieceStyle === 'high_contrast'
        ? obj.pieceStyle
        : current.pieceStyle;

    const nextSettings: AppSettings = {
      threads,
      hashMb,
      reviewPreset,
      boardTheme,
      pieceStyle
    };

    appDb?.saveAppSettings(nextSettings);
    liveController?.updateSettings({ threads, hashMb });
    return nextSettings;
  });

  ipcMain.handle(
    IPC_CHANNELS.DRILL_EVALUATE_MOVE,
    async (_event, rawReq: unknown): Promise<DrillEvaluateResponse> => {
      if (!rawReq || typeof rawReq !== 'object') {
        return { accepted: false, delta: 100, reason: 'Invalid drill payload.' };
      }
      const req = rawReq as DrillEvaluateRequest;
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
  reviewPool?.cancel();
  liveController?.dispose();
  appDb?.close();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
