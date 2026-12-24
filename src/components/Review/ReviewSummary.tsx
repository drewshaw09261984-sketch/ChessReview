import { Loader2, X } from 'lucide-react';
import {
  MOVE_CLASS_META,
  type MoveClass,
  type ReviewProgressEvent,
  type SavedReviewRecord
} from '../../../shared/types';
import { MoveBadge } from '../Board/MoveBadge';
import { NotchPlate } from '../Layout/StitchChrome';

interface ReviewSummaryProps {
  liveOpening: { eco: string; name: string };
  reviewProgress: ReviewProgressEvent | null;
  reviewError: string | null;
  activeReview: SavedReviewRecord | null;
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

function BeveledAccuracyGauge({ accuracy }: { accuracy: number }) {
  const pct = Math.max(0, Math.min(100, accuracy));
  return (
    <div
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold"
      style={{
        border: '2px solid var(--app-accent)',
        color: 'var(--app-accent)'
      }}
    >
      {pct.toFixed(0)}
    </div>
  );
}

export function ReviewSummary({
  liveOpening,
  reviewProgress,
  reviewError,
  activeReview,
  hasBoardMoves,
  onReviewBoardMoves,
  onCancelReview
}: ReviewSummaryProps) {
  const isRunning = reviewProgress?.status === 'running';
  const summary = activeReview?.summary ?? null;
  const bannerName = summary?.opening || liveOpening.name;

  return (
    <section
      data-testid="review-summary"
      className="razor-frame flex min-w-0 flex-col"
    >
      <div className="flex min-w-0 flex-col gap-2.5 px-3 pt-2.5 pb-3">
        {/* Opening Notch Banner + Review Game Button */}
        <div
          data-testid="opening-banner"
          className="flex min-w-0 items-start justify-between gap-2"
        >
          <div className="min-w-0 flex-1 overflow-visible">
            <NotchPlate
              label={bannerName}
              width={320}
              fontSize={9.5}
              letterSpacing={1.1}
              alignLeft
            />
          </div>
          {isRunning ? (
            <button
              type="button"
              onClick={onCancelReview}
              className="stitch-mini-btn -mt-0.5 shrink-0 text-rose-300"
            >
              <X className="h-3 w-3" />
              Cancel
            </button>
          ) : (
            <button
              type="button"
              disabled={!hasBoardMoves}
              onClick={onReviewBoardMoves}
              className="stitch-mini-btn -mt-0.5 shrink-0"
            >
              Review Game
            </button>
          )}
        </div>

        {/* Progress Bar */}
        {isRunning && reviewProgress && (
          <div className="space-y-1.5 border border-cyan-400/25 bg-[#06090e] p-2">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-cyan-200">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Analyzing plies {reviewProgress.completed}/{reviewProgress.total}…
              </span>
              <span className="font-mono text-cyan-300">{reviewProgress.percent}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden bg-slate-800">
              <div
                className="h-full bg-cyan-400 transition-all duration-150"
                style={{ width: `${reviewProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        {reviewError && (
          <div className="border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
            {reviewError}
          </div>
        )}

        {/* Summary Accuracy, Elo Estimate, Phase Accuracy, and 11 Label Counts */}
        {summary && activeReview && (
          <div className="space-y-2.5">
            {/* Two Stitch 9-slice Player Cards */}
            <div className="grid min-w-0 grid-cols-1 gap-2.5 min-[720px]:grid-cols-2">
              {[
                { label: activeReview.game.white || 'White', side: summary.white, isWhite: true },
                { label: activeReview.game.black || 'Black', side: summary.black, isWhite: false }
              ].map((entry) => (
                <div
                  key={entry.isWhite ? 'white' : 'black'}
                  className="stitch-player-card min-w-0 px-2.5 py-2"
                >
                  <div className="flex items-center gap-2">
                    <BeveledAccuracyGauge accuracy={entry.side.accuracy} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] font-bold text-zinc-100">
                        {entry.label}
                      </div>
                      <div className="font-mono text-[10px] text-zinc-400">
                        {entry.side.accuracy.toFixed(1)}%
                      </div>
                    </div>
                  </div>

                  {entry.side.eloEstimate !== null && (
                    <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-zinc-400">
                      <span>Elo Estimate</span>
                      <span className="stitch-elo-val text-[13px]">
                        {entry.side.eloEstimate}
                      </span>
                    </div>
                  )}

                  <div className="mt-1.5 grid grid-cols-3 border-t border-slate-800/80 pt-1 text-center font-mono text-[9.5px] text-zinc-500">
                    <div>
                      Open
                      <strong className="block font-semibold text-zinc-100">
                        {formatAcc(entry.side.phaseAccuracy.opening)}
                      </strong>
                    </div>
                    <div>
                      Mid
                      <strong className="block font-semibold text-zinc-100">
                        {formatAcc(entry.side.phaseAccuracy.middlegame)}
                      </strong>
                    </div>
                    <div>
                      End
                      <strong className="block font-semibold text-zinc-100">
                        {formatAcc(entry.side.phaseAccuracy.endgame)}
                      </strong>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Clean 2-column Classification Grid */}
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 px-0.5 text-[11px]">
              {ORDERED_CLASSES.map((cls) => {
                const wCount = summary.white.counts[cls];
                const bCount = summary.black.counts[cls];
                return (
                  <div key={cls} className="flex items-center justify-between gap-1.5 py-0.5">
                    <span className="inline-flex items-center gap-1.5 text-zinc-400">
                      <MoveBadge classification={cls} size="inline" />
                      <span>{MOVE_CLASS_META[cls].label}</span>
                    </span>
                    <span className="font-mono text-[10.5px] text-zinc-500">
                      <span className={wCount > 0 ? 'font-semibold text-zinc-100' : ''}>
                        {wCount}
                      </span>
                      {' / '}
                      <span className={bCount > 0 ? 'font-semibold text-zinc-100' : ''}>
                        {bCount}
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
