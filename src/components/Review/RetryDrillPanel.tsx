import { CheckCircle2, HelpCircle, RotateCcw, Target, X } from 'lucide-react';
import type { RetryTarget } from '../../../shared/retryDrill';
import { MoveBadge } from '../Board/MoveBadge';

export interface ActiveDrillState {
  playerColor: 'w' | 'b';
  targets: RetryTarget[];
  index: number;
  solvedCount: number;
  hintStage: 0 | 1 | 2;
  evaluating: boolean;
  feedback: { accepted: boolean; message: string } | null;
  completed: boolean;
}

interface RetryDrillPanelProps {
  hasReview: boolean;
  whiteMistakeCount: number;
  blackMistakeCount: number;
  drill: ActiveDrillState | null;
  onStartDrill: (color: 'w' | 'b') => void;
  onRequestHint: () => void;
  onExitDrill: () => void;
}

export function RetryDrillPanel({
  hasReview,
  whiteMistakeCount,
  blackMistakeCount,
  drill,
  onStartDrill,
  onRequestHint,
  onExitDrill
}: RetryDrillPanelProps) {
  if (!hasReview) {
    return null;
  }

  if (!drill) {
    return (
      <section
        data-testid="retry-drill-panel"
        className="rounded-2xl border border-cyan-400/25 bg-[#0b1222]/85 p-3 shadow-[0_0_24px_rgba(0,240,255,0.08)] backdrop-blur-md"
      >
        <div className="mb-2 grid grid-cols-[1fr_auto_1fr] items-center border-b border-cyan-400/15 pb-1.5 text-xs">
          <span className="col-start-2 inline-flex items-center gap-1.5 font-semibold tracking-wider text-cyan-300 uppercase">
            <Target className="h-3.5 w-3.5" />
            Retry Mistakes
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <button
            type="button"
            data-testid="start-drill-white"
            disabled={whiteMistakeCount === 0}
            onClick={() => onStartDrill('w')}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-400/30 bg-[#060911]/85 px-3 py-1.5 font-semibold text-zinc-100 transition hover:border-cyan-300 disabled:opacity-40"
          >
            ⬜ Drill White ({whiteMistakeCount})
          </button>
          <button
            type="button"
            data-testid="start-drill-black"
            disabled={blackMistakeCount === 0}
            onClick={() => onStartDrill('b')}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-400/30 bg-[#060911]/85 px-3 py-1.5 font-semibold text-zinc-100 transition hover:border-cyan-300 disabled:opacity-40"
          >
            ⬛ Drill Black ({blackMistakeCount})
          </button>
        </div>
      </section>
    );
  }

  const currentTarget = drill.targets[drill.index];

  return (
    <section
      data-testid="retry-drill-active"
      className="rounded-2xl border border-amber-400/40 bg-[#0b1222]/90 p-3 shadow-[0_0_24px_rgba(245,158,11,0.14)] backdrop-blur-md"
    >
      <div className="mb-2 grid grid-cols-[1fr_auto_1fr] items-center border-b border-white/10 pb-1.5 text-xs">
        <span className="col-start-2 inline-flex items-center gap-1.5 font-semibold tracking-wider text-amber-300 uppercase">
          <Target className="h-3.5 w-3.5" />
          Retry Drill ({drill.playerColor === 'w' ? 'White' : 'Black'})
        </span>
        <div className="col-start-3 flex items-center justify-self-end gap-2">
          <span className="font-mono text-[11px] text-zinc-300">
            {drill.completed ? drill.targets.length : drill.index + 1} / {drill.targets.length}
          </span>
          <button
            type="button"
            onClick={onExitDrill}
            className="rounded border border-white/10 p-0.5 text-zinc-400 hover:text-zinc-100"
            title="Exit drill"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {drill.completed ? (
        <div className="space-y-2 py-1 text-xs">
          <div className="flex items-center gap-2 font-semibold text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            <span>
              Drill Complete! Solved {drill.solvedCount} / {drill.targets.length} positions.
            </span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onStartDrill(drill.playerColor)}
              className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-[#060911] px-2.5 py-1 text-xs text-cyan-200 hover:border-cyan-300"
            >
              <RotateCcw className="h-3 w-3" />
              Retry Again
            </button>
            <button
              type="button"
              onClick={onExitDrill}
              className="rounded-lg border border-white/10 px-2.5 py-1 text-xs text-zinc-300 hover:text-white"
            >
              Done
            </button>
          </div>
        </div>
      ) : (
        currentTarget && (
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-zinc-200">
                <span>
                  Played <strong className="font-mono">{currentTarget.actualMoveSan}</strong>
                </span>
                <MoveBadge classification={currentTarget.classification} size="inline" />
                <span className="text-zinc-400">— Find a better move!</span>
              </div>
              <button
                type="button"
                data-testid="drill-hint-btn"
                disabled={drill.hintStage >= 2}
                onClick={onRequestHint}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-45"
              >
                <HelpCircle className="h-3.5 w-3.5" />
                {drill.hintStage === 0 ? 'Hint Piece' : drill.hintStage === 1 ? 'Hint Arrow' : 'Hint Shown'}
              </button>
            </div>

            {drill.evaluating && (
              <div className="text-[11px] text-cyan-300">Checking candidate move with Stockfish…</div>
            )}

            {drill.feedback && (
              <div
                data-testid="drill-feedback"
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                  drill.feedback.accepted
                    ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-950/40 text-rose-200'
                }`}
              >
                {drill.feedback.message}
              </div>
            )}
          </div>
        )
      )}
    </section>
  );
}
