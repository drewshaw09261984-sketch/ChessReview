import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import {
  IPC_CHANNELS,
  type AnalyzeRequest,
  type ChessReviewApi,
  type DrillEvaluateRequest,
  type ReviewCompleteMeta,
  type StartReviewRequest
} from '../shared/ipc';
import type {
  AnalysisSnapshot,
  AppSettings,
  AutoReviewQueueStatus,
  DiagnosticsState,
  PlayerSettings,
  ReviewProgressEvent,
  SavedReviewRecord,
  StatsFilter
} from '../shared/types';

const api: ChessReviewApi = {
  getDiagnosticsState: () => ipcRenderer.invoke(IPC_CHANNELS.DIAGNOSTICS_GET_STATE),
  runDbCheck: () => ipcRenderer.invoke(IPC_CHANNELS.DIAGNOSTICS_RUN_DB_CHECK),
  analyzePosition: (request: AnalyzeRequest) => ipcRenderer.invoke(IPC_CHANNELS.ENGINE_ANALYZE, request),
  stopAnalysis: () => ipcRenderer.invoke(IPC_CHANNELS.ENGINE_STOP),
  selectEngineBinary: () => ipcRenderer.invoke(IPC_CHANNELS.ENGINE_SELECT_BINARY),
  restartEngine: () => ipcRenderer.invoke(IPC_CHANNELS.ENGINE_RESTART),
  onAnalysisUpdate: (listener) => {
    const handler = (_event: IpcRendererEvent, snapshot: AnalysisSnapshot) => {
      listener(snapshot);
    };
    ipcRenderer.on(IPC_CHANNELS.ENGINE_ON_ANALYSIS_UPDATE, handler);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.ENGINE_ON_ANALYSIS_UPDATE, handler);
    };
  },
  onDiagnosticsUpdate: (listener) => {
    const handler = (_event: IpcRendererEvent, state: DiagnosticsState) => {
      listener(state);
    };
    ipcRenderer.on(IPC_CHANNELS.ENGINE_ON_DIAGNOSTICS_UPDATE, handler);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.ENGINE_ON_DIAGNOSTICS_UPDATE, handler);
    };
  },
  startReview: (request: StartReviewRequest) => ipcRenderer.invoke(IPC_CHANNELS.REVIEW_START, request),
  cancelReview: () => ipcRenderer.invoke(IPC_CHANNELS.REVIEW_CANCEL),
  listReviews: () => ipcRenderer.invoke(IPC_CHANNELS.REVIEW_LIST),
  loadReview: (reviewId: number) => ipcRenderer.invoke(IPC_CHANNELS.REVIEW_LOAD, reviewId),
  onReviewProgress: (listener) => {
    const handler = (_event: IpcRendererEvent, event: ReviewProgressEvent) => {
      listener(event);
    };
    ipcRenderer.on(IPC_CHANNELS.REVIEW_ON_PROGRESS, handler);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.REVIEW_ON_PROGRESS, handler);
    };
  },
  onReviewComplete: (listener) => {
    const handler = (
      _event: IpcRendererEvent,
      review: SavedReviewRecord,
      meta?: ReviewCompleteMeta
    ) => {
      listener(review, meta);
    };
    ipcRenderer.on(IPC_CHANNELS.REVIEW_ON_COMPLETE, handler);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.REVIEW_ON_COMPLETE, handler);
    };
  },
  getAutoReviewStatus: () => ipcRenderer.invoke(IPC_CHANNELS.AUTO_REVIEW_GET_STATUS),
  setAutoReviewPaused: (paused: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.AUTO_REVIEW_SET_PAUSED, paused),
  retryFailedAutoReviews: () => ipcRenderer.invoke(IPC_CHANNELS.AUTO_REVIEW_RETRY_FAILED),
  onAutoReviewStatus: (listener) => {
    const handler = (_event: IpcRendererEvent, status: AutoReviewQueueStatus) => {
      listener(status);
    };
    ipcRenderer.on(IPC_CHANNELS.AUTO_REVIEW_ON_STATUS, handler);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.AUTO_REVIEW_ON_STATUS, handler);
    };
  },
  getPlayerSettings: () => ipcRenderer.invoke(IPC_CHANNELS.PLAYER_SETTINGS_GET),
  updatePlayerSettings: (next: PlayerSettings) =>
    ipcRenderer.invoke(IPC_CHANNELS.PLAYER_SETTINGS_UPDATE, next),
  getPlayerStats: (filter: StatsFilter) =>
    ipcRenderer.invoke(IPC_CHANNELS.STATS_GET_SNAPSHOT, filter),
  importPgnOrFen: (rawText: string) => ipcRenderer.invoke(IPC_CHANNELS.IMPORT_PGN_OR_FEN, rawText),
  browseAndImportPgnFile: () => ipcRenderer.invoke(IPC_CHANNELS.IMPORT_BROWSE_PGN_FILE),
  importChessCom: (params: { username: string; limit?: number }) =>
    ipcRenderer.invoke(IPC_CHANNELS.IMPORT_CHESS_COM, params),
  importLichess: (params: { username: string; limit?: number }) =>
    ipcRenderer.invoke(IPC_CHANNELS.IMPORT_LICHESS, params),
  listLibraryGames: () => ipcRenderer.invoke(IPC_CHANNELS.LIBRARY_LIST_GAMES),
  loadLibraryGame: (gameId: number) => ipcRenderer.invoke(IPC_CHANNELS.LIBRARY_LOAD_GAME, gameId),
  deleteLibraryGame: (gameId: number) => ipcRenderer.invoke(IPC_CHANNELS.LIBRARY_DELETE_GAME, gameId),
  getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET),
  updateSettings: (next: Partial<AppSettings>) => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE, next),
  evaluateDrillMove: (request: DrillEvaluateRequest) =>
    ipcRenderer.invoke(IPC_CHANNELS.DRILL_EVALUATE_MOVE, request),
  detectOpening: (fens: string[]) => ipcRenderer.invoke(IPC_CHANNELS.OPENING_DETECT, fens)
};

contextBridge.exposeInMainWorld('chessReview', api);
