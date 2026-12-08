import type { AnalysisSnapshot, MoveClass, MoveNode } from './types';
import { formatEvalBarLabel, scoreToWhiteWinProb } from './winProb';

export interface BoardArrow {
  startSquare: string;
  endSquare: string;
  color: string;
  role: 'best' | 'played' | 'alt2' | 'alt3' | 'alt4' | 'alt5';
}

export interface EvalBarState {
  whitePercent: number;
  label: string;
  hasEval: boolean;
}

export interface DestinationBadge {
  square: string;
  classification: MoveClass;
}

export interface LastMoveSquares {
  from: string;
  to: string;
}

const ALT_COLORS: Record<number, { color: string; role: BoardArrow['role'] }> = {
  2: { color: 'rgba(245, 158, 11, 0.78)', role: 'alt2' },
  3: { color: 'rgba(249, 115, 22, 0.72)', role: 'alt3' },
  4: { color: 'rgba(244, 63, 94, 0.68)', role: 'alt4' },
  5: { color: 'rgba(239, 68, 68, 0.62)', role: 'alt5' }
};

export const BEST_ARROW_COLOR = 'rgba(34, 197, 94, 0.92)';
export const PLAYED_ARROW_COLOR = 'rgba(56, 189, 248, 0.92)';

function parseUciSquares(uci: string | undefined): { startSquare: string; endSquare: string } | null {
  if (!uci || uci.length < 4) return null;
  const startSquare = uci.slice(0, 2);
  const endSquare = uci.slice(2, 4);
  if (!/^[a-h][1-8]$/.test(startSquare) || !/^[a-h][1-8]$/.test(endSquare)) {
    return null;
  }
  return { startSquare, endSquare };
}

export function isAnalysisCurrent(
  analysis: AnalysisSnapshot | null,
  expectedRequestId: number,
  expectedMoves?: readonly string[]
): boolean {
  if (!analysis) return false;
  if (analysis.requestId !== expectedRequestId) return false;
  if (analysis.error !== null) return false;
  if (expectedMoves) {
    if (analysis.moves.length !== expectedMoves.length) return false;
    for (let i = 0; i < expectedMoves.length; i++) {
      if (analysis.moves[i] !== expectedMoves[i]) return false;
    }
  }
  return true;
}

export function computeBoardArrows(params: {
  currentNode: MoveNode;
  analysis: AnalysisSnapshot | null;
  expectedRequestId: number;
  expectedMoves?: readonly string[];
  showArrows: boolean;
}): BoardArrow[] {
  const { currentNode, analysis, expectedRequestId, expectedMoves, showArrows } = params;
  if (!showArrows) return [];

  const synced = isAnalysisCurrent(analysis, expectedRequestId, expectedMoves);
  const lines = synced && analysis ? analysis.lines : [];

  const bestLine = lines.find((l) => l.multipv === 1);
  const bestSquares = parseUciSquares(bestLine?.pv[0]);
  const playedSquares = parseUciSquares(currentNode.children[0]?.uci);

  const bestKey = bestSquares ? `${bestSquares.startSquare}-${bestSquares.endSquare}` : null;
  const playedKey = playedSquares ? `${playedSquares.startSquare}-${playedSquares.endSquare}` : null;

  const arrows: BoardArrow[] = [];
  const usedPairs = new Set<string>();

  if (bestKey) usedPairs.add(bestKey);
  if (playedKey) usedPairs.add(playedKey);

  // Draw candidate lines 2-5 underneath
  for (const line of lines) {
    if (line.multipv < 2 || line.multipv > 5) continue;
    const altCfg = ALT_COLORS[line.multipv];
    const sq = parseUciSquares(line.pv[0]);
    if (!altCfg || !sq) continue;
    const pairKey = `${sq.startSquare}-${sq.endSquare}`;
    if (usedPairs.has(pairKey)) continue;
    usedPairs.add(pairKey);
    arrows.push({
      startSquare: sq.startSquare,
      endSquare: sq.endSquare,
      color: altCfg.color,
      role: altCfg.role
    });
  }

  // Draw played continuation (blue) when it differs from engine best (or when engine best hasn't arrived)
  if (playedSquares && playedKey !== bestKey) {
    arrows.push({
      startSquare: playedSquares.startSquare,
      endSquare: playedSquares.endSquare,
      color: PLAYED_ARROW_COLOR,
      role: 'played'
    });
  }

  // Draw engine best move (green) on top
  if (bestSquares) {
    arrows.push({
      startSquare: bestSquares.startSquare,
      endSquare: bestSquares.endSquare,
      color: BEST_ARROW_COLOR,
      role: 'best'
    });
  }

  return arrows;
}

export function computeEvalBarState(params: {
  analysis: AnalysisSnapshot | null;
  expectedRequestId: number;
  expectedMoves?: readonly string[];
}): EvalBarState {
  const { analysis, expectedRequestId, expectedMoves } = params;
  if (!isAnalysisCurrent(analysis, expectedRequestId, expectedMoves) || !analysis) {
    return { whitePercent: 50, label: '0.0', hasEval: false };
  }

  if (analysis.terminal) {
    const score = analysis.lines[0]?.score ?? { cp: 0 };
    return {
      whitePercent: scoreToWhiteWinProb(score, analysis.terminal),
      label: formatEvalBarLabel(score, analysis.terminal),
      hasEval: true
    };
  }

  const top = analysis.lines.find((l) => l.multipv === 1) ?? analysis.lines[0];
  if (!top) {
    return { whitePercent: 50, label: '0.0', hasEval: false };
  }

  return {
    whitePercent: scoreToWhiteWinProb(top.score, null),
    label: formatEvalBarLabel(top.score, null),
    hasEval: true
  };
}

export function computeDestinationBadge(currentNode: MoveNode): DestinationBadge | null {
  const parsed = parseUciSquares(currentNode.uci);
  if (!parsed || !currentNode.classification) return null;
  return {
    square: parsed.endSquare,
    classification: currentNode.classification
  };
}

export function computeLastMoveSquares(currentNode: MoveNode): LastMoveSquares | null {
  const parsed = parseUciSquares(currentNode.uci);
  if (!parsed) return null;
  return {
    from: parsed.startSquare,
    to: parsed.endSquare
  };
}
