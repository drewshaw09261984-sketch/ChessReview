import type {
  AnalysisSnapshot,
  DbStatus,
  DiagnosticsState,
  GameRecord,
  ImportResult,
  LibraryGameItem,
  ReviewPreset,
  ReviewProgressEvent,
  SavedReviewListItem,
  SavedReviewRecord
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
  IMPORT_PGN_OR_FEN: 'import:pgnOrFen',
  IMPORT_CHESS_COM: 'import:chessCom',
  IMPORT_LICHESS: 'import:lichess',
  LIBRARY_LIST_GAMES: 'library:listGames',
  LIBRARY_LOAD_GAME: 'library:loadGame'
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
  source?: string;
  sourceId?: string;
}

export interface StartReviewAck {
  accepted: boolean;
  reviewRequestId: number;
  error: string | null;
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
  onReviewComplete: (listener: (review: SavedReviewRecord) => void) => () => void;
  importPgnOrFen: (rawText: string) => Promise<ImportResult>;
  importChessCom: (params: { username: string; limit?: number }) => Promise<ImportResult>;
  importLichess: (params: { username: string; limit?: number }) => Promise<ImportResult>;
  listLibraryGames: () => Promise<LibraryGameItem[]>;
  loadLibraryGame: (
    gameId: number
  ) => Promise<{ game: GameRecord; latestReview: SavedReviewRecord | null } | null>;
}
