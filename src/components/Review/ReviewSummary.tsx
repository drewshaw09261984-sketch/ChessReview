import { useState } from 'react';
import { Award, BookOpen, FileText, History, Loader2, Play, X } from 'lucide-react';
import {
  MOVE_CLASS_META,
  REVIEW_PRESET_NODES,
  type MoveClass,
  type ReviewPreset,
  type ReviewProgressEvent,
  type SavedReviewListItem,
  type SavedReviewRecord
} from '../../../shared/types';

interface ReviewSummaryProps {
  liveOpening: { eco: string; name: string };
  preset: ReviewPreset;
  onChangePreset: (preset: ReviewPreset) => void;
  reviewProgress: ReviewProgressEvent | null;
  reviewError: string | null;
  activeReview: SavedReviewRecord | null;
  savedReviews: SavedReviewListItem[];
  hasBoardMoves: boolean;
  onReviewBoardMoves: () => void;
  onReviewPgn: (pgn: string) => void;
  onCancelReview: () => void;
  onSelectSavedReview: (reviewId: number) => void;
}

const ORDERED_CLASSES: MoveClass[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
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
  preset,
  onChangePreset,
  reviewProgress,
  reviewError,
  activeReview,
  savedReviews,
  hasBoardMoves,
  onReviewBoardMoves,
  onReviewPgn,
  onCancelReview,
  onSelectSavedReview
}: ReviewSummaryProps) {
  const [showPgnBox, setShowPgnBox] = useState(false);
  const [pgnDraft, setPgnDraft] = useState(SAMPLE_OPERA_PGN);

  const isRunning = reviewProgress?.status === 'running';
  const summary = activeReview?.summary ?? null;
  const bannerEco = summary?.eco || liveOpening.eco;
  const bannerName = summary?.opening || liveOpening.name;

  return (
    <section
      data-testid="review-summary"
      className="flex flex-col gap-3 rounded-2xl border border-cyan-400/25 bg-[#0b1222]/85 p-3 shadow-[0_0_24px_rgba(0,240,255,0.08)] backdrop-blur-md"
    >
      {/* Opening Banner */}
      <div
        data-testid="opening-banner"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-400/20 bg-[#060911]/85 px-3 py-2"
      >
        <div className="flex min-w-0 items-center gap-2">
          <BookOpen className="h-4 w-4 shrink-0 text-amber-300" />
          {bannerEco && (
            <span className="rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber-200">
              {bannerEco}
            </span>
          )}
          <span className="truncate text-xs font-semibold text-zinc-100" title={bannerName}>
            {bannerName}
          </span>
        </div>

        {activeReview && (
          <span className="font-mono text-[10px] text-cyan-300/80">
            {(activeReview.nodes / 1000).toFixed(0)}k nodes • v{activeReview.classifierVersion}
          </span>
        )}
      </div>

      {/* Review Presets & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#060911]/80 p-0.5 text-[11px]">
          {(['fast', 'standard', 'deep'] as const).map((p) => (
            <button
              key={p}
              type="button"
              disabled={isRunning}
              onClick={() => onChangePreset(p)}
              className={`rounded-md px-2 py-1 font-medium capitalize transition ${
                preset === p
                  ? 'bg-cyan-400/20 text-cyan-100 ring-1 ring-cyan-400/50'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {p} ({REVIEW_PRESET_NODES[p] >= 1_000_000 ? `${REVIEW_PRESET_NODES[p] / 1_000_000}M` : `${REVIEW_PRESET_NODES[p] / 1000}k`})
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isRunning ? (
            <button
              type="button"
              onClick={onCancelReview}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-950/60 px-2.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-900/60"
            >
              <X className="h-3.5 w-3.5" />
              Cancel
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={!hasBoardMoves}
                onClick={onReviewBoardMoves}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" />
                Review Board
              </button>
              <button
                type="button"
                onClick={() => setShowPgnBox((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/25 bg-[#060911]/85 px-2.5 py-1.5 text-xs font-medium text-cyan-200 transition hover:border-cyan-300"
              >
                <FileText className="h-3.5 w-3.5" />
                Load PGN
              </button>
            </>
          )}
        </div>
      </div>

      {/* PGN Paste / Sample Drawer */}
      {showPgnBox && !isRunning && (
        <div className="space-y-2 rounded-xl border border-cyan-400/20 bg-[#060911]/85 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-medium text-cyan-300">Paste PGN or choose sample:</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPgnDraft(SAMPLE_OPERA_PGN)}
                className="rounded border border-white/10 bg-[#0b1222] px-2 py-0.5 text-zinc-300 hover:border-cyan-400/40"
              >
                Opera Game (17 moves)
              </button>
              <button
                type="button"
                onClick={() => setPgnDraft(SAMPLE_FOOLS_MATE_PGN)}
                className="rounded border border-white/10 bg-[#0b1222] px-2 py-0.5 text-zinc-300 hover:border-cyan-400/40"
              >
                Fool&apos;s Mate (2 moves)
              </button>
            </div>
          </div>
          <textarea
            value={pgnDraft}
            onChange={(e) => setPgnDraft(e.target.value)}
            rows={4}
            className="w-full rounded-lg border border-cyan-400/20 bg-[#0b1222] p-2 font-mono text-[11px] text-zinc-200 focus:border-cyan-400 focus:outline-none"
            placeholder="Paste PGN here..."
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowPgnBox(false)}
              className="rounded-lg border border-white/10 px-2.5 py-1 text-xs text-zinc-400 hover:text-zinc-200"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                setShowPgnBox(false);
                onReviewPgn(pgnDraft);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
            >
              <Play className="h-3 w-3" />
              Run Review
            </button>
          </div>
        </div>
      )}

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

      {/* Saved Reviews Switcher */}
      {savedReviews.length > 0 && (
        <div className="flex items-center gap-2 text-xs">
          <History className="h-3.5 w-3.5 shrink-0 text-cyan-300/75" />
          <select
            aria-label="Saved reviews"
            value={activeReview?.id ?? ''}
            onChange={(e) => {
              const id = Number.parseInt(e.target.value, 10);
              if (!Number.isNaN(id)) onSelectSavedReview(id);
            }}
            className="min-w-0 flex-1 rounded-lg border border-cyan-400/20 bg-[#060911]/85 px-2.5 py-1 text-xs text-zinc-200 focus:border-cyan-400 focus:outline-none"
          >
            <option value="" disabled>
              Select saved review ({savedReviews.length})…
            </option>
            {savedReviews.map((item) => (
              <option key={item.id} value={item.id}>
                #{item.id} • {item.white} vs {item.black} ({item.whiteAcc.toFixed(1)}% / {item.blackAcc.toFixed(1)}%) — {item.eco || 'Game'}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Summary Accuracy, Elo Estimate, Phase Accuracy, and 10 Label Counts */}
      {summary && activeReview && (
        <div className="space-y-2.5">
          {/* Accuracy + Elo Estimate Header */}
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: activeReview.game.white || 'White', side: summary.white, isWhite: true },
              { label: activeReview.game.black || 'Black', side: summary.black, isWhite: false }
            ].map((entry) => (
              <div
                key={entry.isWhite ? 'white' : 'black'}
                className="rounded-xl border border-white/10 bg-[#060911]/85 p-2.5"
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
                    <span className="font-mono font-semibold text-amber-200">
                      ~{entry.side.eloEstimate}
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

          {/* 10 Label Counts */}
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl border border-white/10 bg-[#060911]/80 p-2.5 text-[11px]">
            {ORDERED_CLASSES.map((cls) => {
              const meta = MOVE_CLASS_META[cls];
              const wCount = summary.white.counts[cls];
              const bCount = summary.black.counts[cls];
              return (
                <div key={cls} className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 text-zinc-300">
                    <span
                      style={{
                        color: meta.color,
                        backgroundColor: meta.bgColor,
                        borderColor: meta.borderColor
                      }}
                      className="inline-flex h-4 w-5 items-center justify-center rounded border text-[9px] font-bold"
                    >
                      {meta.symbol}
                    </span>
                    <span>{meta.label}</span>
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
