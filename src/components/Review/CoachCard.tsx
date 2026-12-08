import { motion } from 'framer-motion';
import { Bot, Play, Square } from 'lucide-react';
import type { CoachFeedback } from '../../../shared/coach';
import type { MoveClass } from '../../../shared/types';
import { MoveBadge } from '../Board/MoveBadge';

interface CoachCardProps {
  ply: number;
  classification: MoveClass | null;
  accuracy: number | null;
  feedback: CoachFeedback;
  isPlayingFollowUp: boolean;
  followUpStepIndex: number;
  onToggleFollowUp: () => void;
}

export function CoachCard({
  ply,
  classification,
  accuracy,
  feedback,
  isPlayingFollowUp,
  followUpStepIndex,
  onToggleFollowUp
}: CoachCardProps) {
  const followUp = feedback.followUp;
  const hasFollowUp = Boolean(followUp && followUp.movesUci.length > 0);

  return (
    <section
      data-testid="coach-card"
      data-ply={ply}
      data-coach-tag={feedback.tag}
      className="rounded-2xl border border-cyan-400/25 bg-[#0b1222]/85 p-3 shadow-[0_0_24px_rgba(0,240,255,0.08)] backdrop-blur-md"
    >
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-cyan-400/15 pb-1.5">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-cyan-300" />
          <span className="text-xs font-semibold tracking-wider text-cyan-300 uppercase">
            Tactical Coach
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {classification && <MoveBadge classification={classification} size="inline" />}
          {accuracy !== null && (
            <span className="font-mono text-[11px] text-zinc-300">{accuracy.toFixed(1)}% acc</span>
          )}
          <span className="font-mono text-[11px] text-zinc-500">Ply {ply}</span>
        </div>
      </div>

      <div className="space-y-2">
        <div className="text-xs font-semibold text-zinc-100">{feedback.headline}</div>
        <p className="text-xs leading-relaxed text-zinc-300">{feedback.detail}</p>

        {hasFollowUp && followUp && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              data-testid="show-followup-btn"
              onClick={onToggleFollowUp}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                isPlayingFollowUp
                  ? 'border border-rose-400/45 bg-rose-950/60 text-rose-200 hover:bg-rose-900/60'
                  : 'border border-cyan-400/40 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/25'
              }`}
            >
              {isPlayingFollowUp ? (
                <>
                  <Square className="h-3 w-3" />
                  Stop Follow-Up
                </>
              ) : (
                <>
                  <Play className="h-3 w-3" />
                  Show Follow-Up
                </>
              )}
            </button>

            {isPlayingFollowUp && (
              <motion.div
                initial={{ opacity: 0, x: 6 }}
                animate={{ opacity: 1, x: 0 }}
                className="flex flex-wrap items-center gap-1 rounded-lg border border-cyan-400/30 bg-[#060911]/85 px-2 py-1 font-mono text-[11px]"
              >
                {followUp.movesSan.map((san, idx) => (
                  <span
                    key={`${idx}-${san}`}
                    className={`rounded px-1 ${
                      idx === followUpStepIndex
                        ? 'bg-cyan-400/30 font-bold text-cyan-100 ring-1 ring-cyan-400'
                        : idx < followUpStepIndex
                          ? 'text-zinc-300'
                          : 'text-zinc-500'
                    }`}
                  >
                    {san}
                  </span>
                ))}
              </motion.div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
