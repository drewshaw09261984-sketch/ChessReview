import { motion } from 'framer-motion';
import type { EvalBarState } from '../../../shared/boardSync';

interface EvalBarProps {
  evalState: EvalBarState;
  orientation: 'white' | 'black';
}

export function EvalBar({ evalState, orientation }: EvalBarProps) {
  const whitePct = Math.max(0, Math.min(100, evalState.whitePercent));
  const whiteFavored = whitePct >= 50;
  const labelAtTop = orientation === 'black' ? whiteFavored : !whiteFavored;

  return (
    <div
      data-testid="eval-bar"
      data-orientation={orientation}
      data-white-pct={whitePct.toFixed(1)}
      className="eval-bar-housing h-full w-full select-none"
    >
      <div className="relative h-full w-full overflow-hidden border border-[#020305] bg-[#141922] shadow-[inset_0_0_6px_rgba(0,0,0,0.85)]">
        <motion.div
          className={`h-full w-full bg-[#e2e8f0] will-change-transform ${
            orientation === 'white' ? 'origin-bottom' : 'origin-top'
          }`}
          initial={false}
          animate={{ scaleY: whitePct / 100 }}
          transition={{ type: 'spring', stiffness: 220, damping: 28, mass: 0.8 }}
        />

        <div className="pointer-events-none absolute top-1/2 right-0 left-0 h-px bg-black/35" />

        <span
          data-testid="eval-bar-label"
          className={`pointer-events-none absolute inset-x-0 z-10 text-center font-mono text-[7px] font-bold tracking-tighter ${
            labelAtTop ? 'top-1 text-slate-200' : 'bottom-1 text-[#020305]'
          }`}
        >
          {evalState.label}
        </span>
      </div>
    </div>
  );
}
