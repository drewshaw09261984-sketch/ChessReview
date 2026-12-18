export type Score = { cp: number } | { mate: number }; // ALWAYS White POV

export interface Line {
  multipv: number;
  depth: number;
  nodes: number;
  score: Score;
  pv: string[];
}

export type TerminalOutcome = 'checkmate' | 'stalemate' | 'draw';

export interface TerminalState {
  outcome: TerminalOutcome;
  winner: 'w' | 'b' | null;
}

export type MoveClass =
  | 'book'
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'tricky'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export type MoveClassification = MoveClass;

export interface MoveClassificationMetadata {
  isSacrifice: boolean;
  isCapture: boolean;
  isRecapture: boolean;
  isRetreat: boolean;
  createsThreat: boolean;
  pvGap: number;
  epLoss: number;
  triggerReason: string | null;
}

export interface MoveClassMeta {
  id: MoveClass;
  label: string;
  color: string;
  bgColor: string;
  borderColor: string;
  tooltip: string;
}

export const MOVE_CLASS_META: Record<MoveClass, MoveClassMeta> = {
  book: {
    id: 'book',
    label: 'Book',
    color: '#fde68a',
    bgColor: '#78532a',
    borderColor: '#d9a05b',
    tooltip: 'Book move'
  },
  brilliant: {
    id: 'brilliant',
    label: 'Brilliant',
    color: '#06141b',
    bgColor: '#22d3ee',
    borderColor: '#67e8f9',
    tooltip: 'Brilliant: good piece sacrifice'
  },
  great: {
    id: 'great',
    label: 'Great',
    color: '#082f49',
    bgColor: '#38bdf8',
    borderColor: '#7dd3fc',
    tooltip: 'Great: only good move or decisive position change'
  },
  best: {
    id: 'best',
    label: 'Best',
    color: '#052e16',
    bgColor: '#22c55e',
    borderColor: '#86efac',
    tooltip: 'Best move'
  },
  excellent: {
    id: 'excellent',
    label: 'Excellent',
    color: '#1a2e05',
    bgColor: '#84cc16',
    borderColor: '#bef264',
    tooltip: 'Excellent move'
  },
  good: {
    id: 'good',
    label: 'Good',
    color: '#052e16',
    bgColor: '#4ade80',
    borderColor: '#86efac',
    tooltip: 'Good move'
  },
  tricky: {
    id: 'tricky',
    label: 'Tricky',
    color: '#faf5ff',
    bgColor: '#7c3aed',
    borderColor: '#c4b5fd',
    tooltip: 'Tricky: creates a difficult tactical threat'
  },
  inaccuracy: {
    id: 'inaccuracy',
    label: 'Inaccuracy',
    color: '#422006',
    bgColor: '#facc15',
    borderColor: '#fef08a',
    tooltip: 'Inaccuracy'
  },
  mistake: {
    id: 'mistake',
    label: 'Mistake',
    color: '#431407',
    bgColor: '#fb923c',
    borderColor: '#fdba74',
    tooltip: 'Mistake'
  },
  miss: {
    id: 'miss',
    label: 'Miss',
    color: '#fef2f2',
    bgColor: '#f43f5e',
    borderColor: '#fda4af',
    tooltip: 'Missed a winning chance'
  },
  blunder: {
    id: 'blunder',
    label: 'Blunder',
    color: '#fef2f2',
    bgColor: '#dc2626',
    borderColor: '#fca5a5',
    tooltip: 'Blunder'
  }
};

export interface MoveNode {
  id: string;
  parentId: string | null;
  uci: string;
  san: string;
  fen: string;
  classification?: MoveClass;
  children: MoveNode[]; // children[0] = main line
}

export type EngineStatus =
  | 'uninitialized'
  | 'starting'
  | 'idle'
  | 'searching'
  | 'stopping'
  | 'error'
  | 'missing';

export interface EngineIdentity {
  idName: string | null;
  idAuthor: string | null;
  evalFile: string | null;
  binaryPath: string | null;
  source: 'bundled' | 'custom' | 'none';
}

export interface AnalysisSnapshot {
  requestId: number;
  fen: string;
  moves: string[];
  sideToMove: 'w' | 'b';
  lines: Line[];
  bestMove: string | null;
  terminal: TerminalState | null;
  status: EngineStatus;
  error: string | null;
  updatedAt: number;
}

export interface DbStatus {
  ok: boolean;
  path: string;
  journalMode: string;
  userVersion: number;
  testRoundTripOk: boolean;
  rowCount: number;
  error: string | null;
}

export interface DiagnosticsState {
  engine: EngineIdentity;
  status: EngineStatus;
  engineError: string | null;
  threads: number;
  hashMb: number;
  db: DbStatus | null;
}

export type ReviewPreset = 'fast' | 'standard' | 'deep';

export const REVIEW_PRESET_NODES: Record<ReviewPreset, number> = {
  fast: 250_000,
  standard: 1_000_000,
  deep: 4_000_000
};

export type GamePhase = 'opening' | 'middlegame' | 'endgame';

export type MoveClassCounts = Record<MoveClass, number>;

export interface SideSummary {
  accuracy: number;
  eloEstimate: number | null;
  moveCount: number;
  phaseAccuracy: Record<GamePhase, number | null>;
  counts: MoveClassCounts;
}

export interface ReviewSummary {
  eco: string;
  opening: string;
  white: SideSummary;
  black: SideSummary;
}

export interface PositionAnalysisRecord {
  ply: number; // 0 = start
  fen: string;
  moveUci: string | null; // null at ply 0
  bestScore: Score;
  bestPv: string[];
  secondScore: Score | null;
  terminal?: TerminalState | null;
}

export interface StoredPositionRow extends PositionAnalysisRecord {
  classification: MoveClass | null;
  accuracy: number | null;
}

export interface GameRecord {
  id: number;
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

export interface SavedReviewRecord {
  id: number;
  gameId: number;
  game: GameRecord;
  engine: string;
  nodes: number;
  classifierVersion: number;
  whiteAcc: number;
  blackAcc: number;
  summary: ReviewSummary;
  positions: StoredPositionRow[];
  createdAt: string;
}

export interface SavedReviewListItem {
  id: number;
  gameId: number;
  white: string;
  black: string;
  result: string;
  eco: string;
  opening: string;
  nodes: number;
  classifierVersion: number;
  whiteAcc: number;
  blackAcc: number;
  createdAt: string;
}

export interface ReviewProgressEvent {
  reviewRequestId: number;
  completed: number;
  total: number;
  percent: number;
  status: 'running' | 'completed' | 'cancelled' | 'error';
  savedReviewId?: number;
  error?: string;
}

export interface LibraryGameItem {
  id: number;
  source: string;
  sourceId: string;
  white: string;
  black: string;
  result: string;
  eco: string;
  opening: string;
  playedAt: string;
  latestReviewId: number | null;
  whiteAcc: number | null;
  blackAcc: number | null;
  whiteEloEstimate: number | null;
  blackEloEstimate: number | null;
}

export interface ImportResult {
  ok: boolean;
  kind: 'pgn' | 'fen' | 'chesscom' | 'lichess';
  inserted: number;
  updated: number;
  games: GameRecord[];
  fen?: string;
  error: string | null;
}

export type BoardThemeId = 'tournament_green' | 'walnut' | 'slate_blue' | 'midnight';
export type PieceStyleId = 'classic' | 'tactical_cyan' | 'high_contrast';

export interface AppSettings {
  threads: number;
  hashMb: number;
  reviewPreset: ReviewPreset;
  boardTheme: BoardThemeId;
  pieceStyle: PieceStyleId;
}

export interface BoardThemeColors {
  id: BoardThemeId;
  name: string;
  light: string;
  dark: string;
  lightNotation: string;
  darkNotation: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardThemeColors> = {
  tournament_green: {
    id: 'tournament_green',
    name: 'Tournament Green',
    light: '#e8ebce',
    dark: '#6e9453',
    lightNotation: '#4f6d3a',
    darkNotation: '#e8ebce'
  },
  walnut: {
    id: 'walnut',
    name: 'Walnut',
    light: '#dcc4a1',
    dark: '#8a5a36',
    lightNotation: '#5b391e',
    darkNotation: '#dcc4a1'
  },
  slate_blue: {
    id: 'slate_blue',
    name: 'Slate Blue',
    light: '#7b8fa8',
    dark: '#253247',
    lightNotation: '#0f172a',
    darkNotation: '#94a3b8'
  },
  midnight: {
    id: 'midnight',
    name: 'Midnight',
    light: '#475569',
    dark: '#0f172a',
    lightNotation: '#090d16',
    darkNotation: '#94a3b8'
  }
};
