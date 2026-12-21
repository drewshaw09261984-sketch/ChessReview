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
      className="relative h-full w-full shrink-0 select-none"
    >
      <div className="absolute top-7 bottom-7 left-1/4 flex w-1/2 flex-col overflow-hidden rounded-md border border-cyan-400/35 bg-[#090e1a] shadow-[0_0_12px_rgba(0,240,255,0.1)]">
        {orientation === 'white' ? (
          <>
            <div className="flex-1 bg-[#111827]" />
            <motion.div
              className="w-full bg-gradient-to-t from-slate-100 via-slate-200 to-cyan-100"
              initial={false}
              animate={{ height: `${whitePct}%` }}
              transition={{ type: 'spring', stiffness: 220, damping: 28, mass: 0.8 }}
            />
          </>
        ) : (
          <>
            <motion.div
              className="w-full bg-gradient-to-b from-slate-100 via-slate-200 to-cyan-100"
              initial={false}
              animate={{ height: `${whitePct}%` }}
              transition={{ type: 'spring', stiffness: 220, damping: 28, mass: 0.8 }}
            />
            <div className="flex-1 bg-[#111827]" />
          </>
        )}

        <div className="pointer-events-none absolute top-1/2 right-0 left-0 h-px bg-cyan-400/50" />
      </div>
      <span
        data-testid="eval-bar-label"
        className={`pointer-events-none absolute inset-x-0 z-10 whitespace-nowrap rounded border border-cyan-300/35 bg-[#07111f] px-0.5 text-center font-mono text-[10px] font-bold tracking-tight text-cyan-100 ${
          labelAtTop ? 'top-1.5' : 'bottom-1.5'
        }`}
      >
        {evalState.label}
      </span>
    </div>
  );
}
