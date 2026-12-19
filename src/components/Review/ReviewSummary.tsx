import { Award, BookOpen, Loader2, Play, X } from 'lucide-react';
import {
  MOVE_CLASS_META,
  type MoveClass,
  type ReviewProgressEvent,
  type SavedReviewRecord
} from '../../../shared/types';
import { MoveBadge } from '../Board/MoveBadge';

interface ReviewSummaryProps {
  liveOpening: { eco: string; name: string };
  reviewProgress: ReviewProgressEvent | null;
  reviewError: string | null;
  activeReview: SavedReviewRecord | null;
  gamePlayers: { white: string; black: string } | null;
  hasBoardMoves: boolean;
  onReviewBoardMoves: () => void;
  onCancelReview: () => void;
}

const ORDERED_CLASSES: MoveClass[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'tricky',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder'
];

export const SAMPLE_OPERA_PGN = `[Event "Paris Opera"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Date "1858.11.02"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8
13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

export const SAMPLE_FOOLS_MATE_PGN = `[Event "Fool's Mate"]
[White "White"]
[Black "Black"]
[Result "0-1"]

1. f3 e5 2. g4 Qh4# 0-1`;

function formatAcc(val: number | null): string {
  if (val === null) return '—';
  return `${val.toFixed(1)}%`;
}

function BeveledAccuracyGauge({ accuracy, isWhite }: { accuracy: number; isWhite: boolean }) {
  const radius = 17;
  const circ = 2 * Math.PI * radius;
  const pct = Math.max(0, Math.min(100, accuracy));
  const offset = circ * (1 - pct / 100);
  const strokeColor = isWhite ? '#00f0ff' : '#38bdf8';

  return (
    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-cyan-400/30 bg-[#060911] shadow-[inset_0_2px_6px_rgba(0,0,0,0.85),0_0_12px_rgba(0,240,255,0.12)]">
      <svg className="h-10 w-10 -rotate-90" viewBox="0 0 44 44">
        <circle
          cx="22"
          cy="22"
          r={radius}
          fill="none"
          stroke="rgba(148,163,184,0.18)"
          strokeWidth="3.5"
        />
        <circle
          cx="22"
          cy="22"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="3.5"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span className="absolute font-mono text-[10px] font-bold text-zinc-100">
        {pct.toFixed(0)}
      </span>
    </div>
  );
}

export function ReviewSummary({
  liveOpening,
  reviewProgress,
  reviewError,
  activeReview,
  gamePlayers,
  hasBoardMoves,
  onReviewBoardMoves,
  onCancelReview
}: ReviewSummaryProps) {
  const isRunning = reviewProgress?.status === 'running';
  const summary = activeReview?.summary ?? null;
  const bannerName = summary?.opening || liveOpening.name;
  const players = activeReview?.game ?? gamePlayers;
  const playerNames = players ? `${players.white} vs ${players.black}` : null;

  return (
    <section
      data-testid="review-summary"
      className="flex min-w-0 flex-col gap-3 rounded-2xl border border-cyan-400/25 bg-[#0b1222]/85 p-3 shadow-[0_0_24px_rgba(0,240,255,0.08)] backdrop-blur-md"
    >
      {/* Opening Banner */}
      <div
        data-testid="opening-banner"
        className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-cyan-400/20 bg-[#060911]/85 px-2.5 py-2 sm:gap-3 sm:px-4 sm:py-3"
      >
        <div className="flex min-w-0 flex-col gap-1">
          {playerNames && (
            <span
              data-testid="review-player-names"
              className="truncate text-xs font-semibold text-zinc-100"
              title={playerNames}
            >
              {playerNames}
            </span>
          )}
          <div className="flex min-w-0 items-center gap-2">
            <BookOpen className="h-5 w-5 shrink-0 text-amber-300" />
            <span className="min-w-0 truncate text-base font-semibold text-zinc-100" title={bannerName}>
              {bannerName}
            </span>
          </div>
        </div>
        {isRunning ? (
          <button
            type="button"
            onClick={onCancelReview}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-rose-400/40 bg-rose-950/60 px-2.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-900/60"
          >
            <X className="h-3.5 w-3.5" />
            Cancel
          </button>
        ) : (
          <button
            type="button"
            disabled={!hasBoardMoves}
            onClick={onReviewBoardMoves}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-cyan-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-40"
          >
            <Play className="h-3.5 w-3.5" />
            Review Board
          </button>
        )}
      </div>

      {/* Progress Bar */}
      {isRunning && reviewProgress && (
        <div className="space-y-1.5 rounded-xl border border-cyan-400/25 bg-[#060911]/85 p-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 text-cyan-200">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Analyzing plies {reviewProgress.completed}/{reviewProgress.total}…
            </span>
            <span className="font-mono text-cyan-300">{reviewProgress.percent}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-cyan-400 transition-all duration-150"
              style={{ width: `${reviewProgress.percent}%` }}
            />
          </div>
        </div>
      )}

      {reviewError && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
          {reviewError}
        </div>
      )}

      {/* Summary Accuracy, Elo Estimate, Phase Accuracy, and 11 Label Counts */}
      {summary && activeReview && (
        <div className="space-y-2.5">
          {/* Accuracy + Elo Estimate Header */}
          <div className="grid min-w-0 grid-cols-1 gap-2 min-[720px]:grid-cols-2">
            {[
              { label: activeReview.game.white || 'White', side: summary.white, isWhite: true },
              { label: activeReview.game.black || 'Black', side: summary.black, isWhite: false }
            ].map((entry) => (
              <div
                key={entry.isWhite ? 'white' : 'black'}
                className="min-w-0 rounded-xl border border-white/10 bg-[#060911]/85 p-2 sm:p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <BeveledAccuracyGauge accuracy={entry.side.accuracy} isWhite={entry.isWhite} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-zinc-200">
                      {entry.isWhite ? '⬜' : '⬛'} {entry.label}
                    </div>
                    <div className="font-mono text-xs font-bold text-cyan-200">
                      {entry.side.accuracy.toFixed(1)}%
                    </div>
                  </div>
                </div>

                {entry.side.eloEstimate !== null && (
                  <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-400">
                    <span className="inline-flex items-center gap-1">
                      <Award className="h-3 w-3 text-amber-300" />
                      Elo Estimate
                    </span>
                    <span className="font-mono text-lg font-bold text-amber-200">
                      {entry.side.eloEstimate}
                    </span>
                  </div>
                )}

                <div className="mt-1.5 grid grid-cols-3 gap-1 border-t border-white/5 pt-1.5 text-center text-[10px]">
                  <div>
                    <div className="text-zinc-500">Open</div>
                    <div className="font-mono text-zinc-200">{formatAcc(entry.side.phaseAccuracy.opening)}</div>
                  </div>
                  <div>
                    <div className="text-zinc-500">Mid</div>
                    <div className="font-mono text-zinc-200">{formatAcc(entry.side.phaseAccuracy.middlegame)}</div>
                  </div>
                  <div>
                    <div className="text-zinc-500">End</div>
                    <div className="font-mono text-zinc-200">{formatAcc(entry.side.phaseAccuracy.endgame)}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* 11 Label Counts */}
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl border border-white/10 bg-[#060911]/80 p-2.5 text-[11px]">
            {ORDERED_CLASSES.map((cls) => {
              const wCount = summary.white.counts[cls];
              const bCount = summary.black.counts[cls];
              return (
                <div key={cls} className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 text-zinc-300">
                    <MoveBadge classification={cls} size="inline" />
                    <span>{MOVE_CLASS_META[cls].label}</span>
                  </span>
                  <span className="font-mono text-zinc-400">
                    <span className={wCount > 0 ? 'font-semibold text-zinc-100' : ''}>{wCount}</span>
                    {' / '}
                    <span className={bCount > 0 ? 'font-semibold text-zinc-100' : ''}>{bCount}</span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
