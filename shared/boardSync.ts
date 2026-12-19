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

export type AlternativeLineSelection = 2 | 3 | 4 | 5 | null;

const ALTERNATIVE_LINE_CYCLE: readonly AlternativeLineSelection[] = [null, 2, 3, 4, 5];

export function cycleAlternativeLine(
  selection: AlternativeLineSelection
): AlternativeLineSelection {
  const index = ALTERNATIVE_LINE_CYCLE.indexOf(selection);
  return ALTERNATIVE_LINE_CYCLE[(index + 1) % ALTERNATIVE_LINE_CYCLE.length] ?? null;
}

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
  selectedLine?: AlternativeLineSelection;
}): BoardArrow[] {
  const { currentNode, analysis, expectedRequestId, expectedMoves, showArrows, selectedLine = null } = params;
  const synced = isAnalysisCurrent(analysis, expectedRequestId, expectedMoves);
  const lines = synced && analysis ? analysis.lines : [];

  const bestLine = lines.find((l) => l.multipv === 1);
  const bestSquares = parseUciSquares(bestLine?.pv[0]);
  const playedSquares = parseUciSquares(currentNode.children[0]?.uci);

  const bestKey = bestSquares ? `${bestSquares.startSquare}-${bestSquares.endSquare}` : null;
  const playedKey = playedSquares ? `${playedSquares.startSquare}-${playedSquares.endSquare}` : null;

  const arrows: BoardArrow[] = [];
  const usedPairs = new Set<string>();

  if (selectedLine !== null) {
    const altCfg = ALT_COLORS[selectedLine];
    const line = lines.find((candidate) => candidate.multipv === selectedLine);
    const sq = line ? parseUciSquares(line.pv[0]) : null;
    if (altCfg && sq) {
      const pairKey = `${sq.startSquare}-${sq.endSquare}`;
      if (!showArrows || (pairKey !== bestKey && pairKey !== playedKey)) {
        usedPairs.add(pairKey);
        arrows.push({
          startSquare: sq.startSquare,
          endSquare: sq.endSquare,
          color: altCfg.color,
          role: altCfg.role
        });
      }
    }
  }

  if (
    showArrows &&
    playedSquares &&
    playedKey !== null &&
    playedKey !== bestKey &&
    !usedPairs.has(playedKey)
  ) {
    arrows.push({
      startSquare: playedSquares.startSquare,
      endSquare: playedSquares.endSquare,
      color: PLAYED_ARROW_COLOR,
      role: 'played'
    });
  }

  if (showArrows && bestSquares) {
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
