import type {
  AnalysisSnapshot,
  DbStatus,
  DiagnosticsState,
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
  REVIEW_ON_COMPLETE: 'review:onComplete'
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
}
