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
  maxThreads?: number;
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

export interface PlayerSettings {
  primaryPlayer: string | null;
  playerAliases: string[];
}

export type ReviewStatus = 'pending' | 'reviewing' | 'complete' | 'error';

export type TimeControlCategory = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'unknown';

export type StatsTimeRange = 'all' | '30d' | '7d' | 'last10' | 'last25' | 'last50';

export type StatsColorFilter = 'all' | 'white' | 'black';

export type StatsTimeControlFilter = 'all' | 'bullet' | 'blitz' | 'rapid' | 'classical';

export interface StatsFilter {
  player: string | null;
  aliases: string[];
  timeRange: StatsTimeRange;
  color: StatsColorFilter;
  timeControl: StatsTimeControlFilter;
}

export interface AutoReviewQueueStatus {
  total: number;
  completed: number;
  pending: number;
  errorCount: number;
  activeGameId: number | null;
  paused: boolean;
  running: boolean;
  yieldedToUser: boolean;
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
  gameHash?: string | null;
  sourceGameUrl?: string | null;
  reviewStatus?: ReviewStatus;
  reviewDepth?: number;
  reviewedAt?: string | null;
  reviewError?: string | null;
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
  reviewStatus: ReviewStatus;
  reviewDepth: number;
  reviewedAt: string | null;
  reviewError: string | null;
  sourceGameUrl: string | null;
  timeControl: TimeControlCategory;
}

export interface ImportResult {
  ok: boolean;
  kind: 'pgn' | 'fen' | 'chesscom' | 'lichess';
  inserted: number;
  updated: number;
  importedCount: number;
  skippedDuplicateCount: number;
  failedCount: number;
  importedGameIds: number[];
  games: GameRecord[];
  fen?: string;
  error: string | null;
}

export interface ReviewedGameStatsInput {
  gameId: number;
  reviewId: number;
  white: string;
  black: string;
  result: string;
  eco: string;
  opening: string;
  playedAt: string;
  timeControl: TimeControlCategory;
  whiteAcc: number;
  blackAcc: number;
  whiteMoveCount: number;
  blackMoveCount: number;
  whiteEloEstimate: number | null;
  blackEloEstimate: number | null;
  whiteCounts: MoveClassCounts;
  blackCounts: MoveClassCounts;
  whitePhaseAcc: Record<GamePhase, number | null>;
  blackPhaseAcc: Record<GamePhase, number | null>;
  whitePhaseCounts: Record<GamePhase, { moves: number; blunders: number; mistakes: number; misses: number; cpLossSum: number; cpLossCount: number }>;
  blackPhaseCounts: Record<GamePhase, { moves: number; blunders: number; mistakes: number; misses: number; cpLossSum: number; cpLossCount: number }>;
}

export interface StatsGamePoint {
  gameId: number;
  reviewId: number;
  playedAt: string;
  opponent: string;
  color: 'white' | 'black';
  result: 'win' | 'loss' | 'draw' | 'unfinished';
  eco: string;
  opening: string;
  accuracy: number;
  eloEstimate: number | null;
}

export interface ColorStatBreakdown {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  unfinished: number;
  winPct: number;
  drawPct: number;
  lossPct: number;
  avgAccuracy: number | null;
  avgElo: number | null;
  moves: number;
  blunderRatePerGame: number;
  mistakeRatePerGame: number;
}

export interface PhaseStatBreakdown {
  phase: GamePhase;
  moves: number;
  avgAccuracy: number | null;
  avgCpLoss: number | null;
  blunders: number;
  mistakes: number;
  misses: number;
  errorRatePct: number;
}

export interface OpeningStatRow {
  key: string;
  eco: string;
  opening: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winPct: number;
  drawPct: number;
  lossPct: number;
  avgAccuracy: number | null;
  avgElo: number | null;
}

export interface CoachingInsight {
  id: string;
  severity: 'warn' | 'info' | 'good';
  title: string;
  detail: string;
}

export interface PlayerStatsSnapshot {
  trackedPlayer: string | null;
  aliases: string[];
  candidates: Array<{ name: string; normalized: string; count: number }>;
  totalLibraryGames: number;
  matchingGamesTotal: number;
  matchingReviewedGames: number;
  matchingFailedGames: number;
  reviewedPlayerMoves: number;
  overallAccuracy: number | null;
  moveWeightedAccuracy: number | null;
  estimatedElo: number | null;
  eloTrendDelta: number | null;
  record: {
    wins: number;
    draws: number;
    losses: number;
    unfinished: number;
    winPct: number;
    drawPct: number;
    lossPct: number;
  };
  timeline: StatsGamePoint[];
  classifications: Record<MoveClass, { count: number; pct: number; perGame: number }>;
  byColor: {
    white: ColorStatBreakdown;
    black: ColorStatBreakdown;
  };
  phases: PhaseStatBreakdown[];
  openings: OpeningStatRow[];
  openingsByColor: {
    all: OpeningStatRow[];
    white: OpeningStatRow[];
    black: OpeningStatRow[];
  };
  insights: CoachingInsight[];
}

export type BoardThemeId =
  | 'tournament_green'
  | 'walnut'
  | 'slate_blue'
  | 'midnight'
  | 'classic-green-preset'
  | 'tournament-wood'
  | 'cyberpunk-neon'
  | 'midnight-obsidian'
  | 'ocean-blue'
  | 'ice-and-frost'
  | 'desert-sand'
  | 'emerald-jade'
  | 'royal-velvet'
  | 'crimson-sunset'
  | 'steampunk-brass'
  | 'noir-monochrome'
  | 'retro-8bit'
  | 'glass-and-quartz'
  | 'marble-elegance'
  | 'autumn-harvest'
  | 'cosmic-nebula'
  | 'vintage-parchment'
  | 'coral-reef'
  | 'coffee-and-cream';

export type PieceStyleId =
  | 'classic'
  | 'tactical_cyan'
  | 'high_contrast'
  | 'blingin'
  | 'catholic'
  | 'ceramics'
  | 'cyber'
  | 'draco'
  | 'filagree'
  | 'geared'
  | 'glitchy'
  | 'majesty'
  | 'origami'
  | 'pixeled'
  | 'play_doh'
  | 'poly'
  | 'seashore'
  | 'spiked'
  | 'steam'
  | 'stenciled'
  | 'toy_story';

export type AppThemeId =
  | 'cyan-hud'
  | 'crimson-tactical'
  | 'emerald-matrix'
  | 'royal-amethyst'
  | 'amber-brass'
  | 'arctic-white';

export interface AppSettings {
  threads: number;
  hashMb: number;
  reviewPreset: ReviewPreset;
  boardTheme: BoardThemeId;
  pieceStyle: PieceStyleId;
  appTheme: AppThemeId;
}

export const DEFAULT_APPEARANCE_SETTINGS: Pick<
  AppSettings,
  'boardTheme' | 'pieceStyle' | 'appTheme'
> = {
  boardTheme: 'slate_blue',
  pieceStyle: 'classic',
  appTheme: 'cyan-hud'
};

export interface AppThemeColors {
  id: AppThemeId;
  name: string;
  description: string;
  bg: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  accent: string;
  accentSecondary: string;
  accentGlow: string;
  text: string;
  textMuted: string;
}

export const APP_THEMES: Record<AppThemeId, AppThemeColors> = {
  'cyan-hud': {
    id: 'cyan-hud',
    name: 'Cyan HUD',
    description: 'Dark steel & electric cyan',
    bg: '#070B12',
    surface: '#0D1522',
    surfaceElevated: '#121E30',
    border: '#1E3A5F',
    accent: '#00E5FF',
    accentSecondary: '#38BDF8',
    accentGlow: 'rgba(0, 229, 255, 0.25)',
    text: '#E6F1FF',
    textMuted: '#7A92B2'
  },
  'crimson-tactical': {
    id: 'crimson-tactical',
    name: 'Crimson Tactical',
    description: 'Carbon obsidian & tactical crimson',
    bg: '#0C080A',
    surface: '#180F13',
    surfaceElevated: '#24161D',
    border: '#4A1D29',
    accent: '#FF3B5C',
    accentSecondary: '#F97316',
    accentGlow: 'rgba(255, 59, 92, 0.25)',
    text: '#FCEBEF',
    textMuted: '#A17A85'
  },
  'emerald-matrix': {
    id: 'emerald-matrix',
    name: 'Emerald Matrix',
    description: 'Deep slate & emerald telemetry',
    bg: '#060E0B',
    surface: '#0C1A14',
    surfaceElevated: '#12261D',
    border: '#1B4332',
    accent: '#10B981',
    accentSecondary: '#34D399',
    accentGlow: 'rgba(16, 185, 129, 0.25)',
    text: '#E6FAF2',
    textMuted: '#6F9E8B'
  },
  'royal-amethyst': {
    id: 'royal-amethyst',
    name: 'Royal Amethyst',
    description: 'Midnight indigo & violet plasma',
    bg: '#090712',
    surface: '#130E24',
    surfaceElevated: '#1D1536',
    border: '#3B2866',
    accent: '#A855F7',
    accentSecondary: '#E879F9',
    accentGlow: 'rgba(168, 85, 247, 0.25)',
    text: '#F3ECFF',
    textMuted: '#917FB0'
  },
  'amber-brass': {
    id: 'amber-brass',
    name: 'Amber Brass',
    description: 'Brushed gunmetal & warm gold',
    bg: '#0D0A07',
    surface: '#19140E',
    surfaceElevated: '#241C13',
    border: '#4D3A22',
    accent: '#F59E0B',
    accentSecondary: '#FCD34D',
    accentGlow: 'rgba(245, 158, 11, 0.25)',
    text: '#FDF4E3',
    textMuted: '#A69274'
  },
  'arctic-white': {
    id: 'arctic-white',
    name: 'White',
    description: 'Crisp alabaster & slate blue',
    bg: '#F4F6FA',
    surface: '#FFFFFF',
    surfaceElevated: '#EBF0F6',
    border: '#CBD5E1',
    accent: '#0284C7',
    accentSecondary: '#0EA5E9',
    accentGlow: 'rgba(2, 132, 199, 0.2)',
    text: '#0F172A',
    textMuted: '#475569'
  }
};

export const APP_THEME_IDS: readonly AppThemeId[] = [
  'cyan-hud',
  'crimson-tactical',
  'emerald-matrix',
  'royal-amethyst',
  'amber-brass',
  'arctic-white'
];

export interface BoardThemeColors {
  id: BoardThemeId;
  name: string;
  light: string;
  dark: string;
  lastMoveLight: string;
  lastMoveDark: string;
  coordLight: string;
  coordDark: string;
  lightNotation: string;
  darkNotation: string;
}

function makeBoardTheme(
  id: BoardThemeId,
  name: string,
  light: string,
  dark: string,
  lastMoveLight: string,
  lastMoveDark: string,
  coordLight?: string,
  coordDark?: string
): BoardThemeColors {
  const cLight = coordLight ?? dark;
  const cDark = coordDark ?? light;
  return {
    id,
    name,
    light,
    dark,
    lastMoveLight,
    lastMoveDark,
    coordLight: cLight,
    coordDark: cDark,
    lightNotation: cLight,
    darkNotation: cDark
  };
}

export const BOARD_THEMES: Record<BoardThemeId, BoardThemeColors> = {
  tournament_green: makeBoardTheme(
    'tournament_green',
    'Tournament Green',
    '#e8ebce',
    '#6e9453',
    'rgba(245, 246, 130, 0.55)',
    'rgba(185, 202, 67, 0.65)',
    '#4f6d3a',
    '#e8ebce'
  ),
  walnut: makeBoardTheme(
    'walnut',
    'Walnut',
    '#dcc4a1',
    '#8a5a36',
    'rgba(240, 217, 123, 0.55)',
    'rgba(201, 162, 63, 0.6)',
    '#5b391e',
    '#dcc4a1'
  ),
  slate_blue: makeBoardTheme(
    'slate_blue',
    'Slate Blue',
    '#7b8fa8',
    '#253247',
    'rgba(0, 240, 255, 0.22)',
    'rgba(0, 240, 255, 0.3)',
    '#0f172a',
    '#94a3b8'
  ),
  midnight: makeBoardTheme(
    'midnight',
    'Midnight',
    '#475569',
    '#0f172a',
    'rgba(56, 189, 248, 0.28)',
    'rgba(56, 189, 248, 0.36)',
    '#090d16',
    '#94a3b8'
  ),
  'classic-green-preset': makeBoardTheme(
    'classic-green-preset',
    'Classic Green',
    '#EBECD0',
    '#739552',
    '#F5F682',
    '#B9CA43'
  ),
  'tournament-wood': makeBoardTheme(
    'tournament-wood',
    'Tournament Wood',
    '#E8CEAB',
    '#9E6B43',
    '#F0D97B',
    '#C9A23F'
  ),
  'cyberpunk-neon': makeBoardTheme(
    'cyberpunk-neon',
    'Cyberpunk Neon',
    '#26324A',
    '#131829',
    '#00E5FF44',
    '#FF2E9755',
    '#7DD3FC',
    '#F472B6'
  ),
  'midnight-obsidian': makeBoardTheme(
    'midnight-obsidian',
    'Midnight Obsidian',
    '#3C424D',
    '#1F242B',
    '#64748B66',
    '#47556977',
    '#CBD5E1',
    '#94A3B8'
  ),
  'ocean-blue': makeBoardTheme(
    'ocean-blue',
    'Ocean Blue',
    '#DDEBF3',
    '#4F7FA3',
    '#7DD3FC66',
    '#0284C766'
  ),
  'ice-and-frost': makeBoardTheme(
    'ice-and-frost',
    'Ice & Frost',
    '#EAF4FA',
    '#8DBAD8',
    '#A5F3FC77',
    '#38BDF877',
    '#1E293B',
    '#E2E8F0'
  ),
  'desert-sand': makeBoardTheme(
    'desert-sand',
    'Desert Sand',
    '#F2DEC0',
    '#C68B59',
    '#FCD34D66',
    '#D9770666'
  ),
  'emerald-jade': makeBoardTheme(
    'emerald-jade',
    'Emerald Jade',
    '#DFEEE7',
    '#2E7D5E',
    '#86EFAC66',
    '#15803D66'
  ),
  'royal-velvet': makeBoardTheme(
    'royal-velvet',
    'Royal Velvet',
    '#EDE4F2',
    '#674172',
    '#E879F955',
    '#9333EA66'
  ),
  'crimson-sunset': makeBoardTheme(
    'crimson-sunset',
    'Crimson Sunset',
    '#F4DFD5',
    '#B04843',
    '#FDBA7466',
    '#EA580C66'
  ),
  'steampunk-brass': makeBoardTheme(
    'steampunk-brass',
    'Steampunk Brass',
    '#E2D1B3',
    '#82623D',
    '#FBBF2466',
    '#B4530966'
  ),
  'noir-monochrome': makeBoardTheme(
    'noir-monochrome',
    'Noir Monochrome',
    '#E6E6E6',
    '#2B2B2B',
    '#9CA3AF77',
    '#6B728088'
  ),
  'retro-8bit': makeBoardTheme(
    'retro-8bit',
    'Retro 8-Bit',
    '#B8D8F8',
    '#3B6EB5',
    '#FDE04788',
    '#EAB30877',
    '#1E293B',
    '#E2E8F0'
  ),
  'glass-and-quartz': makeBoardTheme(
    'glass-and-quartz',
    'Glass & Quartz',
    '#E5EBEF',
    '#7C8E9B',
    '#BAE6FD66',
    '#38BDF866',
    '#1E293B',
    '#E2E8F0'
  ),
  'marble-elegance': makeBoardTheme(
    'marble-elegance',
    'Marble Elegance',
    '#F0F0ED',
    '#5D646B',
    '#CBD5E177',
    '#64748B77'
  ),
  'autumn-harvest': makeBoardTheme(
    'autumn-harvest',
    'Autumn Harvest',
    '#F0D9B5',
    '#A0522D',
    '#FBBF2466',
    '#C2410C66'
  ),
  'cosmic-nebula': makeBoardTheme(
    'cosmic-nebula',
    'Cosmic Nebula',
    '#322E4D',
    '#1B1730',
    '#C084FC55',
    '#7E22CE66',
    '#D8B4FE',
    '#A78BFA'
  ),
  'vintage-parchment': makeBoardTheme(
    'vintage-parchment',
    'Vintage Parchment',
    '#EDE1C7',
    '#9C8362',
    '#E6C26E66',
    '#B38B3A66'
  ),
  'coral-reef': makeBoardTheme(
    'coral-reef',
    'Coral Reef',
    '#D5EFF0',
    '#D96F5E',
    '#FDE04766',
    '#F59E0B66',
    '#1E293B',
    '#E2E8F0'
  ),
  'coffee-and-cream': makeBoardTheme(
    'coffee-and-cream',
    'Coffee & Cream',
    '#EAE0D5',
    '#6F4E37',
    '#D4A37377',
    '#A4714877'
  )
};

export function isBoardThemeId(value: unknown): value is BoardThemeId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(BOARD_THEMES, value);
}

export const PIECE_STYLE_IDS: readonly PieceStyleId[] = [
  'classic',
  'tactical_cyan',
  'high_contrast',
  'blingin',
  'catholic',
  'ceramics',
  'cyber',
  'draco',
  'filagree',
  'geared',
  'glitchy',
  'majesty',
  'origami',
  'pixeled',
  'play_doh',
  'poly',
  'seashore',
  'spiked',
  'steam',
  'stenciled',
  'toy_story'
];

export function isPieceStyleId(value: unknown): value is PieceStyleId {
  return typeof value === 'string' && (PIECE_STYLE_IDS as readonly string[]).includes(value);
}

export function isAppThemeId(value: unknown): value is AppThemeId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(APP_THEMES, value);
}
