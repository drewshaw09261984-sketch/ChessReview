import { useMemo } from 'react';
import { uciLineToSan } from '../../../shared/coach';
import type { AnalysisSnapshot } from '../../../shared/types';
import { formatScore, scoreToWhiteWinProb } from '../../../shared/winProb';

export interface BoardPreviewPayload {
  fen: string;
  lastMove: { from: string; to: string };
  label: string;
}

interface TopLinesPanelProps {
  fen: string;
  ply: number;
  requestId: number;
  analysis: AnalysisSnapshot | null;
  isSynced: boolean;
  isReviewRunning: boolean;
  isEngineMissing: boolean;
  onHoverPreview: (preview: BoardPreviewPayload | null) => void;
  onAddVariation: (movesUci: string[]) => void;
}

function formatNodes(nodes: number): string {
  if (nodes >= 1_000_000) return `${(nodes / 1_000_000).toFixed(1)}M`;
  if (nodes >= 1_000) return `${(nodes / 1_000).toFixed(1)}k`;
  return String(nodes);
}

export function TopLinesPanel({
  fen,
  ply,
  requestId,
  analysis,
  isSynced,
  isReviewRunning,
  isEngineMissing,
  onHoverPreview,
  onAddVariation
}: TopLinesPanelProps) {
  const renderedLines = useMemo(() => {
    if (!isSynced || !analysis) return [];
    return analysis.lines.map((line) => ({
      line,
      steps: uciLineToSan(fen, line.pv, 6),
      winPct: scoreToWhiteWinProb(line.score, analysis.terminal),
      evalText: formatScore(line.score, analysis.terminal)
    }));
  }, [analysis, fen, isSynced]);

  return (
    <section
      data-testid="top-lines-panel"
      data-ply={ply}
      className="rounded-2xl border border-cyan-400/25 bg-[#0b1222]/85 p-3 shadow-[0_0_24px_rgba(0,240,255,0.08)] backdrop-blur-md"
      onMouseLeave={() => onHoverPreview(null)}
    >
      <div className="mb-2 flex items-center justify-between border-b border-cyan-400/15 pb-1.5 text-xs">
        <span className="font-semibold tracking-wider text-cyan-300 uppercase">
          Live Top 5 Engine Lines
        </span>
        <span className="font-mono text-[11px] text-zinc-400">
          Ply {ply} • Req #{requestId}
        </span>
      </div>

      {renderedLines.length === 0 ? (
        <div className="py-3 text-center text-xs text-zinc-500">
          {isReviewRunning
            ? 'Live engine paused during full game review…'
            : isEngineMissing
              ? 'Stockfish binary missing — open Diagnostics to select binary.'
              : 'Calculating lines…'}
        </div>
      ) : (
        <div className="space-y-1">
          {renderedLines.map(({ line, steps, winPct, evalText }) => {
            const firstStep = steps[0];
            return (
              <div
                key={line.multipv}
                data-testid={`top-line-${line.multipv}`}
                onMouseEnter={() => {
                  if (firstStep) {
                    onHoverPreview({
                      fen: firstStep.fenAfter,
                      lastMove: {
                        from: firstStep.uci.slice(0, 2),
                        to: firstStep.uci.slice(2, 4)
                      },
                      label: `Preview #${line.multipv}: ${firstStep.san}`
                    });
                  }
                }}
                onClick={() => {
                  if (firstStep) {
                    onHoverPreview(null);
                    onAddVariation([firstStep.uci]);
                  }
                }}
                className="flex cursor-pointer items-center gap-2 rounded-md border border-white/5 bg-[#060911]/75 px-2 py-1 text-xs transition hover:border-cyan-400/40 hover:bg-cyan-500/10"
              >
                <span className="w-5 shrink-0 font-mono text-[11px] text-cyan-300/75">
                  #{line.multipv}
                </span>
                <span
                  className={`w-14 shrink-0 rounded px-1.5 py-0.5 text-center font-mono text-[11px] font-bold ${
                    winPct >= 55
                      ? 'bg-slate-100 text-slate-900'
                      : winPct <= 45
                        ? 'bg-slate-800 text-zinc-100'
                        : 'bg-slate-600 text-zinc-100'
                  }`}
                >
                  {evalText}
                </span>
                <span className="w-16 shrink-0 font-mono text-[10px] text-zinc-400">
                  d{line.depth} • {formatNodes(line.nodes)}
                </span>
                <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden font-mono text-[11px] text-zinc-200">
                  {steps.length === 0 ? (
                    <span className="text-zinc-500">(terminal)</span>
                  ) : (
                    steps.map((step, idx) => (
                      <button
                        key={`${line.multipv}-${idx}-${step.uci}`}
                        type="button"
                        onMouseEnter={(e) => {
                          e.stopPropagation();
                          onHoverPreview({
                            fen: step.fenAfter,
                            lastMove: {
                              from: step.uci.slice(0, 2),
                              to: step.uci.slice(2, 4)
                            },
                            label: `Preview #${line.multipv}: ${steps
                              .slice(0, idx + 1)
                              .map((s) => s.san)
                              .join(' ')}`
                          });
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onHoverPreview(null);
                          onAddVariation(steps.slice(0, idx + 1).map((s) => s.uci));
                        }}
                        className="rounded px-1 py-0.5 transition hover:bg-cyan-400/25 hover:text-cyan-100"
                      >
                        {step.san}
                      </button>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
