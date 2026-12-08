import { useCallback, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { MoveClass, StoredPositionRow } from '../../../shared/types';
import { formatEvalBarLabel, scoreToWhiteWinProb } from '../../../shared/winProb';

export interface EvalGraphPoint {
  ply: number;
  whiteWinPct: number;
  evalLabel: string;
  classification: MoveClass | null;
}

interface EvalGraphProps {
  positions: readonly StoredPositionRow[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

const SVG_W = 600;
const SVG_H = 120;
const PAD_X = 8;
const PAD_Y = 10;

const MARKER_COLORS: Partial<Record<MoveClass, string>> = {
  blunder: '#ef4444',
  miss: '#f43f5e',
  mistake: '#fb923c',
  brilliant: '#22d3ee'
};

export function buildEvalGraphPoints(positions: readonly StoredPositionRow[]): EvalGraphPoint[] {
  return [...positions]
    .sort((a, b) => a.ply - b.ply)
    .map((pos) => ({
      ply: pos.ply,
      whiteWinPct: scoreToWhiteWinProb(pos.bestScore, pos.terminal),
      evalLabel: formatEvalBarLabel(pos.bestScore, pos.terminal),
      classification: pos.classification
    }));
}

export function EvalGraph({ positions, currentPly, onSelectPly }: EvalGraphProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [scrubbing, setScrubbing] = useState(false);

  const points = useMemo(() => buildEvalGraphPoints(positions), [positions]);

  const toX = useCallback(
    (ply: number) => {
      const maxPly = Math.max(1, points.length - 1);
      return PAD_X + (ply / maxPly) * (SVG_W - PAD_X * 2);
    },
    [points.length]
  );

  const toY = useCallback((whiteWinPct: number) => {
    const clamped = Math.max(0, Math.min(100, whiteWinPct));
    return PAD_Y + ((100 - clamped) / 100) * (SVG_H - PAD_Y * 2);
  }, []);

  const linePath = useMemo(() => {
    if (points.length === 0) return '';
    return points
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(pt.ply).toFixed(1)} ${toY(pt.whiteWinPct).toFixed(1)}`)
      .join(' ');
  }, [points, toX, toY]);

  const areaPath = useMemo(() => {
    if (points.length === 0) return '';
    const firstX = toX(points[0]!.ply).toFixed(1);
    const lastX = toX(points[points.length - 1]!.ply).toFixed(1);
    const baseY = (SVG_H - PAD_Y).toFixed(1);
    return `${linePath} L ${lastX} ${baseY} L ${firstX} ${baseY} Z`;
  }, [linePath, points, toX]);

  const jumpFromPointer = useCallback(
    (clientX: number) => {
      if (points.length <= 1 || !svgRef.current) return;
      const rect = svgRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rel = (clientX - rect.left) / rect.width;
      const clamped = Math.max(0, Math.min(1, rel));
      const targetIdx = Math.round(clamped * (points.length - 1));
      const target = points[targetIdx];
      if (target) {
        onSelectPly(target.ply);
      }
    },
    [onSelectPly, points]
  );

  const handlePointerDown = (e: PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setScrubbing(true);
    jumpFromPointer(e.clientX);
  };

  const handlePointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!scrubbing) return;
    jumpFromPointer(e.clientX);
  };

  const handlePointerUp = (e: PointerEvent<SVGSVGElement>) => {
    if (scrubbing) {
      setScrubbing(false);
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const clampedPly = Math.max(0, Math.min(currentPly, Math.max(0, points.length - 1)));
  const activePoint = points[clampedPly];

  return (
    <section
      data-testid="eval-graph"
      data-ply={currentPly}
      className="rounded-2xl border border-cyan-400/25 bg-[#0b1222]/85 p-3 shadow-[0_0_24px_rgba(0,240,255,0.08)] backdrop-blur-md"
    >
      <div className="mb-1.5 flex items-center justify-between text-xs">
        <span className="font-semibold tracking-wider text-cyan-300 uppercase">
          Eval Waveform
        </span>
        <span className="font-mono text-[11px] text-zinc-400">
          {activePoint ? `Ply ${activePoint.ply} • ${activePoint.evalLabel}` : 'Run a review to plot'}
        </span>
      </div>

      {points.length < 2 ? (
        <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-cyan-400/20 bg-[#060911]/75 text-xs text-zinc-500">
          Run a game review to view the evaluation waveform &amp; blunder markers.
        </div>
      ) : (
        <div className="relative overflow-hidden rounded-xl border border-cyan-400/20 bg-[#060911]/90">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            className="h-24 w-full cursor-crosshair select-none"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
          >
            <defs>
              <linearGradient id="evalAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#00f0ff" stopOpacity="0.38" />
                <stop offset="50%" stopColor="#00f0ff" stopOpacity="0.12" />
                <stop offset="100%" stopColor="#060911" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* 50% equilibrium line */}
            <line
              x1={PAD_X}
              y1={SVG_H / 2}
              x2={SVG_W - PAD_X}
              y2={SVG_H / 2}
              stroke="rgba(0, 240, 255, 0.28)"
              strokeDasharray="4 4"
              strokeWidth="1"
            />

            {/* Area & neon waveform */}
            <path d={areaPath} fill="url(#evalAreaGrad)" />
            <path
              d={linePath}
              fill="none"
              stroke="#00f0ff"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />

            {/* Blunder / Miss / Mistake / Brilliant markers */}
            {points.map((pt) => {
              const color = pt.classification ? MARKER_COLORS[pt.classification] : undefined;
              if (!color) return null;
              return (
                <circle
                  key={`marker-${pt.ply}`}
                  data-graph-marker-ply={pt.ply}
                  data-graph-marker-class={pt.classification}
                  cx={toX(pt.ply)}
                  cy={toY(pt.whiteWinPct)}
                  r={pt.ply === clampedPly ? 5.5 : 4}
                  fill={color}
                  stroke="#060911"
                  strokeWidth="1.5"
                />
              );
            })}

            {/* Active ply cursor */}
            {activePoint && (
              <g data-testid="eval-graph-cursor" data-cursor-ply={activePoint.ply}>
                <line
                  x1={toX(activePoint.ply)}
                  y1={PAD_Y - 2}
                  x2={toX(activePoint.ply)}
                  y2={SVG_H - PAD_Y + 2}
                  stroke="#f8fafc"
                  strokeWidth="1.5"
                  strokeOpacity="0.8"
                />
                <circle
                  cx={toX(activePoint.ply)}
                  cy={toY(activePoint.whiteWinPct)}
                  r="4.5"
                  fill="#00f0ff"
                  stroke="#f8fafc"
                  strokeWidth="1.5"
                />
              </g>
            )}
          </svg>
        </div>
      )}
    </section>
  );
}
