import { AlertCircle, CheckCircle2, Loader2, Pause, Play, RotateCcw } from 'lucide-react';
import type { AutoReviewQueueStatus } from '../../../shared/types';

interface AutoReviewIndicatorProps {
  status: AutoReviewQueueStatus | null;
  onTogglePause: (paused: boolean) => void;
  onRetryFailed: () => void;
}

export function AutoReviewIndicator({
  status,
  onTogglePause,
  onRetryFailed
}: AutoReviewIndicatorProps) {
  if (!status || status.total === 0) return null;

  const isWorking = status.running || status.pending > 0;
  const pct = status.total > 0 ? Math.round((status.completed / status.total) * 100) : 0;

  let label = 'All reviewed';
  if (status.paused && status.pending > 0) label = 'Paused';
  else if (status.yieldedToUser && status.pending > 0) label = 'Waiting';
  else if (status.running) label = 'Analyzing...';
  else if (status.pending > 0) label = 'Queued';
  else if (status.errorCount > 0) label = `${status.errorCount} failed`;

  return (
    <div
      data-testid="auto-review-indicator"
      className="flex flex-wrap items-center gap-2 border-b border-cyan-400/15 bg-[#060911]/80 px-5 py-1.5 text-[11px] text-zinc-300"
    >
      <div className="flex items-center gap-1.5">
        {status.running && !status.paused && !status.yieldedToUser ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-300" />
        ) : status.errorCount > 0 && !isWorking ? (
          <AlertCircle className="h-3.5 w-3.5 text-rose-300" />
        ) : (
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
        )}
        <span className="font-mono text-zinc-200">
          Reviewed {status.completed} / {status.total}
        </span>
        <span className="text-zinc-500">•</span>
        <span
          className={
            status.running && !status.paused && !status.yieldedToUser
              ? 'text-cyan-300'
              : status.errorCount > 0 && !isWorking
                ? 'text-rose-300'
                : 'text-zinc-400'
          }
        >
          {label}
        </span>
      </div>

      {isWorking && (
        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full bg-cyan-400 transition-all duration-300"
            style={{ width: `${Math.max(4, Math.min(100, pct))}%` }}
          />
        </div>
      )}

      <div className="ml-auto flex items-center gap-1.5">
        {isWorking && (
          <button
            type="button"
            data-testid="auto-review-pause-toggle"
            onClick={() => onTogglePause(!status.paused)}
            className="inline-flex items-center gap-1 border border-cyan-400/30 bg-[#0b1222] px-2 py-0.5 text-[10px] font-semibold text-cyan-200 transition hover:border-cyan-300 hover:bg-cyan-500/10"
          >
            {status.paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
            {status.paused ? 'Resume' : 'Pause'}
          </button>
        )}
        {status.errorCount > 0 && (
          <button
            type="button"
            data-testid="auto-review-retry-btn"
            onClick={onRetryFailed}
            className="inline-flex items-center gap-1 border border-rose-400/40 bg-rose-950/40 px-2 py-0.5 text-[10px] font-semibold text-rose-200 transition hover:border-rose-300 hover:bg-rose-500/20"
          >
            <RotateCcw className="h-3 w-3" />
            Retry ({status.errorCount})
          </button>
        )}
      </div>
    </div>
  );
}
