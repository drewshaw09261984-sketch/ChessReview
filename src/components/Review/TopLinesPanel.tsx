import { useMemo, useRef } from 'react';
import { uciLineToSan, type SanStep } from '../../../shared/coach';
import type { AnalysisSnapshot } from '../../../shared/types';
import { formatScore, scoreToWhiteWinProb } from '../../../shared/winProb';
import { NotchPlate } from '../Layout/StitchChrome';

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
  const sanCacheRef = useRef<Map<string, SanStep[]>>(new Map());
  const sanCacheFenRef = useRef<string>(fen);

  const renderedLines = useMemo(() => {
    if (sanCacheFenRef.current !== fen) {
      sanCacheFenRef.current = fen;
      sanCacheRef.current.clear();
    }
    if (!isSynced || !analysis) return [];
    return analysis.lines.map((line) => {
      const pvKey = line.pv.join(' ');
      let steps = sanCacheRef.current.get(pvKey);
      if (!steps) {
        steps = uciLineToSan(fen, line.pv, 6);
        sanCacheRef.current.set(pvKey, steps);
      }
      return {
        line,
        steps,
        winPct: scoreToWhiteWinProb(line.score, analysis.terminal),
        evalText: formatScore(line.score, analysis.terminal)
      };
    });
  }, [analysis, fen, isSynced]);

  return (
    <section
      data-testid="top-lines-panel"
      data-ply={ply}
      data-request-id={requestId}
      className="razor-frame min-w-0"
      onMouseLeave={() => onHoverPreview(null)}
    >
      <div className="flex flex-col gap-2 px-3 pt-2 pb-3">
        <div className="flex items-start justify-center">
          <NotchPlate label="ENGINE LINES" width={184} fontSize={11.5} letterSpacing={2.0} />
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
          <div className="flex flex-col gap-2 px-0.5">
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
                  className="stitch-engine-row flex min-w-0 cursor-pointer flex-wrap items-center gap-2 px-2.5 py-1.5 font-mono text-[10.5px]"
                >
                  <span className="w-5 shrink-0 text-zinc-500">#{line.multipv}</span>
                  <span
                    className={`w-14 shrink-0 rounded-[2px] px-1.5 py-0.5 text-center text-[10.5px] font-bold ${
                      winPct >= 55
                        ? 'bg-slate-800 text-zinc-100'
                        : winPct <= 45
                          ? 'bg-slate-900 text-zinc-300'
                          : 'bg-slate-800 text-zinc-200'
                    }`}
                  >
                    {evalText}
                  </span>
                  <span className="w-16 shrink-0 text-[9.5px] text-zinc-500">
                    d{line.depth} • {formatNodes(line.nodes)}
                  </span>
                  <div className="relative z-[8] flex min-w-0 flex-1 flex-wrap items-center gap-1 text-[10.5px] text-zinc-100">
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
                          className="px-1 py-0.5 transition hover:bg-cyan-400/20 hover:text-cyan-200"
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
      </div>
    </section>
  );
}
