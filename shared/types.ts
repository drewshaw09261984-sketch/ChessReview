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

export interface MoveNode {
  id: string;
  parentId: string | null;
  uci: string;
  san: string;
  fen: string;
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
