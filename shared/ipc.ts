import type {
  AnalysisSnapshot,
  AppSettings,
  AutoReviewQueueStatus,
  DbStatus,
  DiagnosticsState,
  GameRecord,
  ImportResult,
  LibraryGameItem,
  MoveClass,
  PlayerSettings,
  PlayerStatsSnapshot,
  ReviewPreset,
  ReviewProgressEvent,
  SavedReviewListItem,
  SavedReviewRecord,
  Score,
  StatsFilter,
  TerminalState
} from './types';

export const IPC_CHANNELS = {
  DIAGNOSTICS_GET_STATE: 'diagnostics:getState',
  DIAGNOSTICS_RUN_DB_CHECK: 'diagnostics:runDbCheck',
  ENGINE_ANALYZE: 'engine:analyze',
  ENGINE_STOP: 'engine:stop',
  ENGINE_SELECT_BINARY: 'engine:selectBinary',
  ENGINE_RESTART: 'engine:restart',
  ENGINE_ON_ANALYSIS_UPDATE: 'engine:onAnalysisUpdate',
  ENGINE_ON_DIAGNOSTICS_UPDATE: 'engine:onDiagnosticsUpdate',
  REVIEW_START: 'review:start',
  REVIEW_CANCEL: 'review:cancel',
  REVIEW_LIST: 'review:list',
  REVIEW_LOAD: 'review:load',
  REVIEW_ON_PROGRESS: 'review:onProgress',
  REVIEW_ON_COMPLETE: 'review:onComplete',
  AUTO_REVIEW_GET_STATUS: 'autoReview:getStatus',
  AUTO_REVIEW_SET_PAUSED: 'autoReview:setPaused',
  AUTO_REVIEW_RETRY_FAILED: 'autoReview:retryFailed',
  AUTO_REVIEW_ON_STATUS: 'autoReview:onStatus',
  PLAYER_SETTINGS_GET: 'playerSettings:get',
  PLAYER_SETTINGS_UPDATE: 'playerSettings:update',
  STATS_GET_SNAPSHOT: 'stats:getSnapshot',
  IMPORT_PGN_OR_FEN: 'import:pgnOrFen',
  IMPORT_BROWSE_PGN_FILE: 'import:browsePgnFile',
  IMPORT_CHESS_COM: 'import:chessCom',
  IMPORT_LICHESS: 'import:lichess',
  LIBRARY_LIST_GAMES: 'library:listGames',
  LIBRARY_LOAD_GAME: 'library:loadGame',
  LIBRARY_DELETE_GAME: 'library:deleteGame',
  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',
  DRILL_EVALUATE_MOVE: 'drill:evaluateMove',
  OPENING_DETECT: 'opening:detect'
} as const;

export interface AnalyzeRequest {
  requestId: number;
  fen: string;
  moves?: string[];
}

export interface AnalyzeAck {
  accepted: boolean;
  requestId: number;
  error: string | null;
}

export interface StartReviewRequest {
  reviewRequestId: number;
  pgn: string;
  preset: ReviewPreset;
  gameId?: number;
  source?: string;
  sourceId?: string;
}

export interface StartReviewAck {
  accepted: boolean;
  reviewRequestId: number;
  error: string | null;
}

export interface DrillEvaluateRequest {
  fenBefore: string;
  attemptUci: string;
  moverColor: 'w' | 'b';
  actualMoveUci: string;
  actualMoveSan: string;
  classification: MoveClass;
  beforeScore: Score;
  beforeTerminal: TerminalState | null;
  bestPv: string[];
  bestSan: string;
  secondScore: Score | null;
}

export interface DrillEvaluateResponse {
  accepted: boolean;
  delta: number;
  reason: string;
}

export interface ReviewCompleteMeta {
  origin: 'manual' | 'auto';
  reviewRequestId?: number;
}

export interface ChessReviewApi {
  getDiagnosticsState: () => Promise<DiagnosticsState>;
  runDbCheck: () => Promise<DbStatus>;
  analyzePosition: (request: AnalyzeRequest) => Promise<AnalyzeAck>;
  stopAnalysis: () => Promise<void>;
  selectEngineBinary: () => Promise<DiagnosticsState>;
  restartEngine: () => Promise<DiagnosticsState>;
  onAnalysisUpdate: (listener: (snapshot: AnalysisSnapshot) => void) => () => void;
  onDiagnosticsUpdate: (listener: (state: DiagnosticsState) => void) => () => void;
  startReview: (request: StartReviewRequest) => Promise<StartReviewAck>;
  cancelReview: () => Promise<void>;
  listReviews: () => Promise<SavedReviewListItem[]>;
  loadReview: (reviewId: number) => Promise<SavedReviewRecord | null>;
  onReviewProgress: (listener: (event: ReviewProgressEvent) => void) => () => void;
  onReviewComplete: (
    listener: (review: SavedReviewRecord, meta?: ReviewCompleteMeta) => void
  ) => () => void;
  getAutoReviewStatus: () => Promise<AutoReviewQueueStatus>;
  setAutoReviewPaused: (paused: boolean) => Promise<AutoReviewQueueStatus>;
  retryFailedAutoReviews: () => Promise<AutoReviewQueueStatus>;
  onAutoReviewStatus: (listener: (status: AutoReviewQueueStatus) => void) => () => void;
  getPlayerSettings: () => Promise<PlayerSettings>;
  updatePlayerSettings: (next: PlayerSettings) => Promise<PlayerSettings>;
  getPlayerStats: (filter: StatsFilter) => Promise<PlayerStatsSnapshot>;
  importPgnOrFen: (rawText: string) => Promise<ImportResult>;
  browseAndImportPgnFile: () => Promise<ImportResult | null>;
  importChessCom: (params: { username: string; limit?: number }) => Promise<ImportResult>;
  importLichess: (params: { username: string; limit?: number }) => Promise<ImportResult>;
  listLibraryGames: () => Promise<LibraryGameItem[]>;
  loadLibraryGame: (
    gameId: number
  ) => Promise<{ game: GameRecord; latestReview: SavedReviewRecord | null } | null>;
  deleteLibraryGame: (gameId: number) => Promise<boolean>;
  getSettings: () => Promise<AppSettings>;
  updateSettings: (next: Partial<AppSettings>) => Promise<AppSettings>;
  evaluateDrillMove: (request: DrillEvaluateRequest) => Promise<DrillEvaluateResponse>;
  detectOpening: (fens: string[]) => Promise<{ eco: string; name: string }>;
}
