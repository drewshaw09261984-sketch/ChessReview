import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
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
  const graphRef = useRef<HTMLDivElement | null>(null);
  const [dimensions, setDimensions] = useState({ width: 600, height: 180 });
  const [scrubbing, setScrubbing] = useState(false);

  const points = useMemo(() => buildEvalGraphPoints(positions), [positions]);
  const hasGraph = points.length >= 2;

  useEffect(() => {
    if (!hasGraph) return;
    const container = graphRef.current;
    if (!container) return;

    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setDimensions({ width, height });
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [hasGraph]);

  const toX = useCallback(
    (ply: number) => {
      const maxPly = Math.max(1, points.length - 1);
      return PAD_X + (ply / maxPly) * (dimensions.width - PAD_X * 2);
    },
    [dimensions.width, points.length]
  );

  const toY = useCallback(
    (whiteWinPct: number) => {
      const clamped = Math.max(0, Math.min(100, whiteWinPct));
      return PAD_Y + ((100 - clamped) / 100) * (dimensions.height - PAD_Y * 2);
    },
    [dimensions.height]
  );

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
    const baseY = (dimensions.height - PAD_Y).toFixed(1);
    return `${linePath} L ${lastX} ${baseY} L ${firstX} ${baseY} Z`;
  }, [dimensions.height, linePath, points, toX]);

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
      className="eval-graph-card flex min-w-0 flex-col rounded-2xl border border-cyan-400/25 bg-[#0b1222]/85 shadow-[0_0_24px_rgba(0,240,255,0.08)] backdrop-blur-md"
    >
      <div className="relative grid shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b border-cyan-400/15 px-3 pt-2 pb-1.5 text-xs">
        <span className="col-start-2 text-center font-semibold tracking-wider text-cyan-300 uppercase">
          Eval
        </span>
      </div>

      {!hasGraph ? (
        <div className="flex min-h-0 flex-1 items-center justify-center bg-[#060911]/75 px-2 text-center text-xs text-zinc-500">
          Run a game review to view the evaluation waveform &amp; blunder markers.
        </div>
      ) : (
        <div
          ref={graphRef}
          data-testid="eval-graph-plot"
          className="relative min-h-0 w-full flex-1 overflow-hidden bg-[#060911]/90"
        >
          <svg
            ref={svgRef}
            viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
            width={dimensions.width}
            height={dimensions.height}
            className="block h-full min-w-0 w-full max-w-full cursor-crosshair select-none"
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
              y1={dimensions.height / 2}
              x2={dimensions.width - PAD_X}
              y2={dimensions.height / 2}
              stroke="rgba(0, 240, 255, 0.28)"
              strokeDasharray="4 4"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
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
              vectorEffect="non-scaling-stroke"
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
                  vectorEffect="non-scaling-stroke"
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
                  y2={dimensions.height - PAD_Y + 2}
                  stroke="#f8fafc"
                  strokeWidth="1.5"
                  strokeOpacity="0.8"
                  vectorEffect="non-scaling-stroke"
                />
                <circle
                  cx={toX(activePoint.ply)}
                  cy={toY(activePoint.whiteWinPct)}
                  r="4.5"
                  fill="#00f0ff"
                  stroke="#f8fafc"
                  strokeWidth="1.5"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            )}
          </svg>
        </div>
      )}
    </section>
  );
}
