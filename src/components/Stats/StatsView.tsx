import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Download,
  Info,
  Loader2,
  Plus,
  RotateCcw,
  TrendingDown,
  TrendingUp,
  UserPlus,
  X
} from 'lucide-react';
import {
  MOVE_CLASS_META,
  type AutoReviewQueueStatus,
  type MoveClass,
  type OpeningStatRow,
  type PlayerSettings,
  type PlayerStatsSnapshot,
  type StatsColorFilter,
  type StatsGamePoint,
  type StatsTimeControlFilter,
  type StatsTimeRange
} from '../../../shared/types';
import { MoveBadge } from '../Board/MoveBadge';

interface StatsViewProps {
  autoReviewStatus: AutoReviewQueueStatus | null;
  reviewRevision: number;
  onOpenImport: () => void;
  onOpenGameReview: (gameId: number) => void;
  onOpenLibraryOpening: (openingQuery: string) => void;
  onRetryFailed: () => void;
}

const MOVE_CLASS_ORDER: readonly MoveClass[] = [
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

const TIME_RANGE_OPTIONS: ReadonlyArray<{ id: StatsTimeRange; label: string }> = [
  { id: 'all', label: 'All Time' },
  { id: '30d', label: 'Last 30 Days' },
  { id: '7d', label: 'Last 7 Days' },
  { id: 'last10', label: 'Last 10' },
  { id: 'last25', label: 'Last 25' },
  { id: 'last50', label: 'Last 50' }
];

const COLOR_OPTIONS: ReadonlyArray<{ id: StatsColorFilter; label: string }> = [
  { id: 'all', label: 'All Colors' },
  { id: 'white', label: 'White' },
  { id: 'black', label: 'Black' }
];

const TIME_CONTROL_OPTIONS: ReadonlyArray<{ id: StatsTimeControlFilter; label: string }> = [
  { id: 'all', label: 'All Controls' },
  { id: 'bullet', label: 'Bullet' },
  { id: 'blitz', label: 'Blitz' },
  { id: 'rapid', label: 'Rapid' },
  { id: 'classical', label: 'Classical' }
];

type OpeningSortKey = 'games' | 'winPct' | 'drawPct' | 'lossPct' | 'avgAccuracy' | 'avgElo';

function TrendChart({
  title,
  points,
  valueKey,
  strokeColor,
  fillColor,
  minValue,
  maxValue,
  formatValue,
  onSelectGame
}: {
  title: string;
  points: readonly StatsGamePoint[];
  valueKey: 'accuracy' | 'eloEstimate';
  strokeColor: string;
  fillColor: string;
  minValue?: number;
  maxValue?: number;
  formatValue: (v: number) => string;
  onSelectGame: (gameId: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 480, height: 180 });
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const validPoints = useMemo(
    () =>
      points
        .map((pt, idx) => ({
          pt,
          origIdx: idx,
          value: valueKey === 'accuracy' ? pt.accuracy : pt.eloEstimate
        }))
        .filter((item): item is { pt: StatsGamePoint; origIdx: number; value: number } => item.value !== null),
    [points, valueKey]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) {
        setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const padL = 42;
  const padR = 14;
  const padT = 14;
  const padB = 22;

  const domain = useMemo(() => {
    if (validPoints.length === 0) return { min: 0, max: 100 };
    const vals = validPoints.map((v) => v.value);
    const dataMin = Math.min(...vals);
    const dataMax = Math.max(...vals);
    const lo = minValue !== undefined ? minValue : Math.floor((dataMin - 60) / 50) * 50;
    const hi = maxValue !== undefined ? maxValue : Math.ceil((dataMax + 60) / 50) * 50;
    return { min: lo, max: hi <= lo ? lo + 100 : hi };
  }, [maxValue, minValue, validPoints]);

  const toX = (i: number) => {
    if (validPoints.length <= 1) return padL + (size.width - padL - padR) / 2;
    return padL + (i / (validPoints.length - 1)) * (size.width - padL - padR);
  };
  const toY = (val: number) => {
    const t = (val - domain.min) / (domain.max - domain.min);
    return padT + (1 - Math.max(0, Math.min(1, t))) * (size.height - padT - padB);
  };

  const linePath = validPoints
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.value).toFixed(1)}`)
    .join(' ');
  const areaPath =
    validPoints.length >= 2
      ? `${linePath} L ${toX(validPoints.length - 1).toFixed(1)} ${(size.height - padB).toFixed(1)} L ${toX(0).toFixed(1)} ${(size.height - padB).toFixed(1)} Z`
      : '';

  const hovered = hoveredIdx !== null ? validPoints[hoveredIdx] ?? null : null;
  const midVal = (domain.min + domain.max) / 2;

  return (
    <div className="relative rounded-xl border border-cyan-400/20 bg-[#0b1222]/85 p-3 backdrop-blur-md">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-bold tracking-wider text-zinc-200 uppercase">{title}</span>
        {validPoints.length > 0 && (
          <span className="font-mono text-[10px] text-zinc-400">
            Latest: <strong className="text-zinc-100">{formatValue(validPoints[validPoints.length - 1]!.value)}</strong>
          </span>
        )}
      </div>

      <div ref={containerRef} className="relative h-[170px] w-full">
        {validPoints.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-zinc-500">
            Not enough data yet (Elo requires ≥10 moves per game).
          </div>
        ) : (
          <svg
            width={size.width}
            height={size.height}
            className="block h-full w-full overflow-visible"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            {[domain.min, midVal, domain.max].map((tick) => {
              const y = toY(tick);
              return (
                <g key={tick}>
                  <line
                    x1={padL}
                    x2={size.width - padR}
                    y1={y}
                    y2={y}
                    stroke="rgba(148,163,184,0.16)"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padL - 6}
                    y={y + 3}
                    textAnchor="end"
                    fill="rgba(148,163,184,0.8)"
                    fontSize="10"
                    fontFamily="ui-monospace, monospace"
                  >
                    {formatValue(tick)}
                  </text>
                </g>
              );
            })}

            {areaPath && <path d={areaPath} fill={fillColor} />}
            {validPoints.length >= 2 && (
              <path d={linePath} fill="none" stroke={strokeColor} strokeWidth="2" strokeLinejoin="round" />
            )}

            {validPoints.map((item, i) => {
              const cx = toX(i);
              const cy = toY(item.value);
              const isHover = hoveredIdx === i;
              return (
                <g key={`${item.pt.gameId}-${valueKey}`}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isHover ? 5.5 : 3.2}
                    fill={isHover ? '#e0f2fe' : strokeColor}
                    stroke="#060911"
                    strokeWidth="1.5"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(i)}
                    onClick={() => onSelectGame(item.pt.gameId)}
                  />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={12}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(i)}
                    onClick={() => onSelectGame(item.pt.gameId)}
                  />
                </g>
              );
            })}
          </svg>
        )}

        {hovered && hoveredIdx !== null && (
          <div
            className="pointer-events-none absolute top-2 z-20 max-w-[230px] border border-cyan-400/45 bg-[#060911]/95 px-2.5 py-1.5 text-[10px] text-zinc-200 shadow-lg"
            style={{
              left: toX(hoveredIdx) > size.width * 0.6 ? undefined : Math.max(8, toX(hoveredIdx) + 10),
              right: toX(hoveredIdx) > size.width * 0.6 ? Math.max(8, size.width - toX(hoveredIdx) + 10) : undefined
            }}
          >
            <div className="font-mono text-cyan-200">{formatValue(hovered.value)}</div>
            <div className="truncate font-semibold text-zinc-100">
              vs {hovered.pt.opponent}{' '}
              <span className="text-zinc-400">({hovered.pt.color})</span>
            </div>
            <div className="truncate text-zinc-400">
              {hovered.pt.opening}
            </div>
            <div className="mt-0.5 flex items-center justify-between gap-2 text-zinc-500">
              <span>{hovered.pt.playedAt || 'Unknown date'}</span>
              <span
                className={
                  hovered.pt.result === 'win'
                    ? 'text-emerald-300'
                    : hovered.pt.result === 'loss'
                      ? 'text-rose-300'
                      : 'text-zinc-300'
                }
              >
                {hovered.pt.result.toUpperCase()} • Click to open
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function StatsView({
  autoReviewStatus,
  reviewRevision,
  onOpenImport,
  onOpenGameReview,
  onOpenLibraryOpening,
  onRetryFailed
}: StatsViewProps) {
  const [playerSettings, setPlayerSettings] = useState<PlayerSettings>({
    primaryPlayer: null,
    playerAliases: []
  });
  const [timeRange, setTimeRange] = useState<StatsTimeRange>('all');
  const [colorFilter, setColorFilter] = useState<StatsColorFilter>('all');
  const [timeControlFilter, setTimeControlFilter] = useState<StatsTimeControlFilter>('all');
  const [snapshot, setSnapshot] = useState<PlayerStatsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [aliasPopoverOpen, setAliasPopoverOpen] = useState(false);
  const [aliasInput, setAliasInput] = useState('');

  const [openingSortKey, setOpeningSortKey] = useState<OpeningSortKey>('games');
  const [openingSortDir, setOpeningSortDir] = useState<'asc' | 'desc'>('desc');
  const [openingColorFilter, setOpeningColorFilter] = useState<StatsColorFilter>('all');

  // Load persisted player settings once
  useEffect(() => {
    void window.chessReview
      .getPlayerSettings()
      .then((res) => setPlayerSettings(res))
      .catch(() => {
        // Non-fatal fallback
      });
  }, []);

  const loadSnapshot = useCallback(async () => {
    try {
      setError(null);
      const data = await window.chessReview.getPlayerStats({
        player: playerSettings.primaryPlayer,
        aliases: playerSettings.playerAliases,
        timeRange,
        color: colorFilter,
        timeControl: timeControlFilter
      });
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to compute player stats.');
    } finally {
      setLoading(false);
    }
  }, [colorFilter, playerSettings.playerAliases, playerSettings.primaryPlayer, timeControlFilter, timeRange]);

  const hasLoadedOnceRef = useRef(false);
  useEffect(() => {
    if (!hasLoadedOnceRef.current) {
      hasLoadedOnceRef.current = true;
      void loadSnapshot();
      return;
    }
    const timer = setTimeout(() => {
      void loadSnapshot();
    }, 300);
    return () => clearTimeout(timer);
  }, [loadSnapshot, reviewRevision]);

  const handleSelectPrimary = async (name: string) => {
    const next: PlayerSettings = {
      primaryPlayer: name || null,
      playerAliases: playerSettings.playerAliases
    };
    const saved = await window.chessReview.updatePlayerSettings(next);
    setPlayerSettings(saved);
  };

  const handleAddAlias = async () => {
    const trimmed = aliasInput.trim();
    if (!trimmed) return;
    const next: PlayerSettings = {
      primaryPlayer: playerSettings.primaryPlayer ?? snapshot?.trackedPlayer ?? null,
      playerAliases: [...playerSettings.playerAliases, trimmed]
    };
    const saved = await window.chessReview.updatePlayerSettings(next);
    setPlayerSettings(saved);
    setAliasInput('');
  };

  const handleRemoveAlias = async (alias: string) => {
    const next: PlayerSettings = {
      primaryPlayer: playerSettings.primaryPlayer,
      playerAliases: playerSettings.playerAliases.filter((a) => a !== alias)
    };
    const saved = await window.chessReview.updatePlayerSettings(next);
    setPlayerSettings(saved);
  };

  const toggleOpeningSort = (key: OpeningSortKey) => {
    if (openingSortKey === key) {
      setOpeningSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setOpeningSortKey(key);
      setOpeningSortDir('desc');
    }
  };

  const effectiveOpeningColor: StatsColorFilter =
    colorFilter !== 'all' ? colorFilter : openingColorFilter;

  const sortedOpenings = useMemo<OpeningStatRow[]>(() => {
    if (!snapshot) return [];
    const copy = [...snapshot.openingsByColor[effectiveOpeningColor]];
    const dir = openingSortDir === 'desc' ? -1 : 1;
    copy.sort((a, b) => {
      const av = a[openingSortKey] ?? -1;
      const bv = b[openingSortKey] ?? -1;
      return (av - bv) * dir;
    });
    return copy;
  }, [effectiveOpeningColor, openingSortDir, openingSortKey, snapshot]);

  if (loading && !snapshot) {
    return (
      <div className="flex flex-1 items-center justify-center p-10 text-sm text-zinc-400">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-cyan-300" />
        Loading player stats…
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-1 items-center justify-center p-10">
        <div className="max-w-md border border-rose-400/40 bg-rose-950/35 p-5 text-center text-xs text-rose-100">
          <AlertTriangle className="mx-auto mb-2 h-5 w-5 text-rose-300" />
          <div className="font-semibold">Unable to load stats</div>
          <div className="mt-1 text-rose-200/80">{error}</div>
        </div>
      </div>
    );
  }

  if (!snapshot || snapshot.totalLibraryGames === 0) {
    return (
      <div
        data-testid="stats-empty-state"
        className="flex flex-1 items-center justify-center p-8"
      >
        <div className="max-w-md border border-cyan-400/25 bg-[#0b1222]/85 p-8 text-center backdrop-blur-md">
          <BarChart3 className="mx-auto mb-3 h-8 w-8 text-cyan-300/80" />
          <h2 className="text-sm font-bold tracking-wider text-cyan-100 uppercase">
            No Games Imported Yet
          </h2>
          <p className="mt-2 text-xs text-zinc-400">
            Import your PGN files or connect a Chess.com / Lichess account to build your performance profile.
          </p>
          <button
            type="button"
            onClick={onOpenImport}
            className="mt-4 inline-flex items-center gap-1.5 bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400"
          >
            <Download className="h-3.5 w-3.5" />
            Import Games
          </button>
        </div>
      </div>
    );
  }

  const coveragePct =
    snapshot.matchingGamesTotal > 0
      ? Math.round((snapshot.matchingReviewedGames / snapshot.matchingGamesTotal) * 100)
      : 0;
  const isQueueActive = Boolean(autoReviewStatus && (autoReviewStatus.running || autoReviewStatus.pending > 0));

  return (
    <main
      data-testid="stats-view"
      className="hud-enter flex-1 overflow-y-auto px-5 py-4"
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-4 pb-8">
        {/* Header & Filter Bar */}
        <section className="flex flex-wrap items-center justify-between gap-3 border border-cyan-400/25 bg-[#0b1222]/85 px-4 py-3 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                Stats for:
              </span>
              <select
                data-testid="stats-player-select"
                value={snapshot.trackedPlayer ?? ''}
                onChange={(e) => void handleSelectPrimary(e.target.value)}
                className="border border-cyan-400/35 bg-[#060911] px-2.5 py-1 text-xs font-semibold text-cyan-100 focus:border-cyan-300 focus:outline-none"
              >
                {snapshot.candidates.map((c) => (
                  <option key={c.normalized} value={c.name}>
                    {c.name} ({c.count} {c.count === 1 ? 'game' : 'games'})
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <button
                type="button"
                data-testid="stats-aliases-btn"
                onClick={() => setAliasPopoverOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 border border-white/15 bg-[#060911] px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-cyan-400/40 hover:text-cyan-200"
              >
                <UserPlus className="h-3.5 w-3.5 text-cyan-300" />
                Aliases ({playerSettings.playerAliases.length})
              </button>

              {aliasPopoverOpen && (
                <div className="absolute top-full left-0 z-30 mt-2 w-72 border border-cyan-400/40 bg-[#0b1222] p-3 shadow-2xl">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-bold tracking-wider text-cyan-200 uppercase">
                      Player Aliases
                    </span>
                    <button
                      type="button"
                      onClick={() => setAliasPopoverOpen(false)}
                      className="text-zinc-400 hover:text-zinc-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="mb-2 text-[10px] text-zinc-400">
                    Merge alternate usernames or spellings into {snapshot.trackedPlayer}.
                  </p>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={aliasInput}
                      onChange={(e) => setAliasInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleAddAlias();
                      }}
                      placeholder="Add username…"
                      className="flex-1 border border-cyan-400/25 bg-[#060911] px-2 py-1 text-xs text-zinc-100 focus:border-cyan-300 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddAlias()}
                      className="inline-flex items-center gap-1 bg-cyan-500 px-2 py-1 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {playerSettings.playerAliases.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {playerSettings.playerAliases.map((alias) => (
                        <span
                          key={alias}
                          className="inline-flex items-center gap-1 border border-cyan-400/30 bg-[#060911] px-2 py-0.5 text-[11px] text-cyan-100"
                        >
                          {alias}
                          <button
                            type="button"
                            onClick={() => void handleRemoveAlias(alias)}
                            className="text-zinc-400 hover:text-rose-300"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Time range"
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value as StatsTimeRange)}
              className="border border-white/15 bg-[#060911] px-2.5 py-1 text-[11px] text-zinc-200 focus:border-cyan-400 focus:outline-none"
            >
              {TIME_RANGE_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Color filter"
              value={colorFilter}
              onChange={(e) => setColorFilter(e.target.value as StatsColorFilter)}
              className="border border-white/15 bg-[#060911] px-2.5 py-1 text-[11px] text-zinc-200 focus:border-cyan-400 focus:outline-none"
            >
              {COLOR_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Time control filter"
              value={timeControlFilter}
              onChange={(e) => setTimeControlFilter(e.target.value as StatsTimeControlFilter)}
              className="border border-white/15 bg-[#060911] px-2.5 py-1 text-[11px] text-zinc-200 focus:border-cyan-400 focus:outline-none"
            >
              {TIME_CONTROL_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex w-full flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2 text-[11px]">
            <div className="flex items-center gap-2 text-zinc-300">
              <span>
                Based on{' '}
                <strong className="font-mono text-cyan-200">
                  {snapshot.matchingReviewedGames} / {snapshot.matchingGamesTotal}
                </strong>{' '}
                matching reviewed games
              </span>
              {isQueueActive && (
                <div className="flex items-center gap-1.5 text-cyan-300">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  <div className="h-1.5 w-24 overflow-hidden bg-white/10">
                    <div
                      className="h-full bg-cyan-400 transition-all duration-300"
                      style={{ width: `${Math.max(4, coveragePct)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {snapshot.matchingFailedGames > 0 && (
              <button
                type="button"
                onClick={onRetryFailed}
                className="inline-flex items-center gap-1 border border-rose-400/40 bg-rose-950/40 px-2 py-0.5 text-[10px] font-semibold text-rose-200 hover:bg-rose-500/20"
              >
                <RotateCcw className="h-3 w-3" />
                {snapshot.matchingFailedGames} failed • Retry
              </button>
            )}
          </div>
        </section>

        {/* Analyzing skeleton if no reviewed games yet */}
        {snapshot.matchingReviewedGames === 0 ? (
          <div
            data-testid="stats-analyzing-state"
            className="border border-cyan-400/20 bg-[#0b1222]/85 p-8 text-center backdrop-blur-md"
          >
            {isQueueActive ? (
              <>
                <Loader2 className="mx-auto mb-3 h-7 w-7 animate-spin text-cyan-300" />
                <h3 className="text-sm font-bold text-cyan-100 uppercase">Analyzing Your Games</h3>
                <p className="mt-1 text-xs text-zinc-400">
                  Stats will populate live as soon as the first matching game finishes reviewing.
                </p>
              </>
            ) : (
              <>
                <Info className="mx-auto mb-3 h-7 w-7 text-zinc-400" />
                <h3 className="text-sm font-bold text-zinc-200 uppercase">
                  No Reviewed Games Match Current Filters
                </h3>
                <p className="mt-1 text-xs text-zinc-400">
                  Try widening your time range, color, or time control filters.
                </p>
              </>
            )}
          </div>
        ) : (
          <>
            {/* 1. KPI Summary Cards */}
            <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div
                className="border border-cyan-400/25 bg-[#0b1222]/85 p-3.5 backdrop-blur-md"
                title={
                  snapshot.moveWeightedAccuracy !== null
                    ? `Move-weighted accuracy: ${snapshot.moveWeightedAccuracy.toFixed(1)}%`
                    : undefined
                }
              >
                <div className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                  Overall Accuracy
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-cyan-200">
                  {snapshot.overallAccuracy !== null ? `${snapshot.overallAccuracy.toFixed(1)}%` : '—'}
                </div>
                {snapshot.moveWeightedAccuracy !== null && (
                  <div className="mt-1 text-[10px] text-zinc-500">
                    Move-weighted: {snapshot.moveWeightedAccuracy.toFixed(1)}%
                  </div>
                )}
              </div>

              <div className="border border-cyan-400/25 bg-[#0b1222]/85 p-3.5 backdrop-blur-md">
                <div className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                  Est. Performance Elo
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-bold text-sky-200">
                    {snapshot.estimatedElo ?? '—'}
                  </span>
                  {snapshot.eloTrendDelta !== null && snapshot.eloTrendDelta !== 0 && (
                    <span
                      className={`inline-flex items-center gap-0.5 font-mono text-[11px] font-semibold ${
                        snapshot.eloTrendDelta > 0 ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {snapshot.eloTrendDelta > 0 ? (
                        <TrendingUp className="h-3 w-3" />
                      ) : (
                        <TrendingDown className="h-3 w-3" />
                      )}
                      {snapshot.eloTrendDelta > 0 ? '+' : ''}
                      {snapshot.eloTrendDelta}
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[10px] text-zinc-500">
                  Estimate (games ≥10 moves)
                </div>
              </div>

              <div className="border border-cyan-400/25 bg-[#0b1222]/85 p-3.5 backdrop-blur-md">
                <div className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                  W / D / L Record
                </div>
                <div className="mt-1 flex items-baseline gap-2 font-mono text-lg font-bold">
                  <span className="text-emerald-300">{snapshot.record.wins}W</span>
                  <span className="text-zinc-400">{snapshot.record.draws}D</span>
                  <span className="text-rose-300">{snapshot.record.losses}L</span>
                </div>
                <div className="mt-2 flex h-2 w-full overflow-hidden bg-white/10">
                  <div
                    className="h-full bg-emerald-400"
                    style={{ width: `${snapshot.record.winPct}%` }}
                  />
                  <div
                    className="h-full bg-zinc-400"
                    style={{ width: `${snapshot.record.drawPct}%` }}
                  />
                  <div
                    className="h-full bg-rose-400"
                    style={{ width: `${snapshot.record.lossPct}%` }}
                  />
                </div>
                <div className="mt-1 flex justify-between font-mono text-[10px] text-zinc-400">
                  <span>{snapshot.record.winPct.toFixed(0)}%</span>
                  <span>{snapshot.record.drawPct.toFixed(0)}%</span>
                  <span>{snapshot.record.lossPct.toFixed(0)}%</span>
                </div>
              </div>

              <div className="border border-cyan-400/25 bg-[#0b1222]/85 p-3.5 backdrop-blur-md">
                <div className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                  Games &amp; Player Moves
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-zinc-100">
                  {snapshot.matchingReviewedGames}
                </div>
                <div className="mt-1 text-[10px] text-zinc-500">
                  {snapshot.reviewedPlayerMoves.toLocaleString()} player moves analyzed
                </div>
              </div>
            </section>

            {/* 2. Trend Over Time Charts */}
            <section className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <TrendChart
                title="Accuracy % Over Time"
                points={snapshot.timeline}
                valueKey="accuracy"
                strokeColor="#22d3ee"
                fillColor="rgba(34, 211, 238, 0.12)"
                minValue={0}
                maxValue={100}
                formatValue={(v) => `${v.toFixed(0)}%`}
                onSelectGame={onOpenGameReview}
              />
              <TrendChart
                title="Estimated Elo Over Time"
                points={snapshot.timeline}
                valueKey="eloEstimate"
                strokeColor="#38bdf8"
                fillColor="rgba(56, 189, 248, 0.12)"
                formatValue={(v) => `${Math.round(v)}`}
                onSelectGame={onOpenGameReview}
              />
            </section>

            {/* 3. Move Classification Breakdown + 4. Key Leaks */}
            <section className="grid grid-cols-1 gap-3 lg:grid-cols-3">
              <div className="border border-cyan-400/20 bg-[#0b1222]/85 p-4 backdrop-blur-md lg:col-span-2">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-xs font-bold tracking-wider text-cyan-100 uppercase">
                    Move Classifications (Your Moves Only)
                  </h3>
                  <span className="font-mono text-[10px] text-zinc-400">
                    {snapshot.reviewedPlayerMoves.toLocaleString()} moves
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {MOVE_CLASS_ORDER.map((cls) => {
                    const meta = MOVE_CLASS_META[cls];
                    const stat = snapshot.classifications[cls];
                    return (
                      <div
                        key={cls}
                        className="flex items-center justify-between gap-2 border border-white/10 bg-[#060911]/80 px-2.5 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <MoveBadge classification={cls} size="inline" />
                          <span className="truncate text-xs font-medium text-zinc-200">
                            {meta.label}
                          </span>
                        </div>
                        <div className="text-right font-mono">
                          <div className="text-xs font-bold text-zinc-100">{stat.count}</div>
                          <div className="text-[10px] text-zinc-400">
                            {stat.pct.toFixed(1)}% · {stat.perGame.toFixed(1)}/g
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="border border-cyan-400/20 bg-[#0b1222]/85 p-4 backdrop-blur-md">
                <h3 className="mb-3 text-xs font-bold tracking-wider text-cyan-100 uppercase">
                  Key Leaks &amp; Insights
                </h3>
                {snapshot.insights.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    Play and review a few more games to unlock data-backed coaching callouts.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {snapshot.insights.map((ins) => (
                      <div
                        key={ins.id}
                        className={`border px-3 py-2 text-xs ${
                          ins.severity === 'warn'
                            ? 'border-amber-400/35 bg-amber-950/25 text-amber-100'
                            : ins.severity === 'good'
                              ? 'border-emerald-400/35 bg-emerald-950/25 text-emerald-100'
                              : 'border-cyan-400/25 bg-[#060911]/80 text-zinc-200'
                        }`}
                      >
                        <div className="font-semibold">{ins.title}</div>
                        <div className="mt-0.5 text-[11px] opacity-80">{ins.detail}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* 5. White vs Black + 6. Game Phase Breakdown */}
            <section className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div className="border border-cyan-400/20 bg-[#0b1222]/85 p-4 backdrop-blur-md">
                <h3 className="mb-3 text-xs font-bold tracking-wider text-cyan-100 uppercase">
                  White vs. Black Comparison
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  {(['white', 'black'] as const).map((col) => {
                    const c = snapshot.byColor[col];
                    return (
                      <div
                        key={col}
                        className="border border-white/10 bg-[#060911]/80 p-3 text-xs"
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <span className="font-bold uppercase tracking-wider text-zinc-100">
                            {col}
                          </span>
                          <span className="font-mono text-[10px] text-zinc-400">
                            {c.games} {c.games === 1 ? 'game' : 'games'}
                          </span>
                        </div>
                        <dl className="space-y-1 font-mono text-[11px]">
                          <div className="flex justify-between">
                            <dt className="text-zinc-400">W/D/L %</dt>
                            <dd className="text-zinc-100">
                              {c.winPct.toFixed(0)}/{c.drawPct.toFixed(0)}/{c.lossPct.toFixed(0)}
                            </dd>
                          </div>
                          <div className="flex justify-between">
                            <dt className="text-zinc-400">Avg Acc</dt>
                            <dd className="text-cyan-200">
                              {c.avgAccuracy !== null ? `${c.avgAccuracy.toFixed(1)}%` : '—'}
                            </dd>
                          </div>
                          <div className="flex justify-between">
                            <dt className="text-zinc-400">Avg Elo</dt>
                            <dd className="text-sky-200">{c.avgElo ?? '—'}</dd>
                          </div>
                          <div className="flex justify-between">
                            <dt className="text-zinc-400">Blunders/g</dt>
                            <dd className="text-rose-300">{c.blunderRatePerGame.toFixed(2)}</dd>
                          </div>
                          <div className="flex justify-between">
                            <dt className="text-zinc-400">Mistakes/g</dt>
                            <dd className="text-amber-300">{c.mistakeRatePerGame.toFixed(2)}</dd>
                          </div>
                        </dl>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="border border-cyan-400/20 bg-[#0b1222]/85 p-4 backdrop-blur-md">
                <h3 className="mb-3 text-xs font-bold tracking-wider text-cyan-100 uppercase">
                  Game Phase Breakdown
                </h3>
                <div className="space-y-2.5">
                  {snapshot.phases.map((p) => (
                    <div
                      key={p.phase}
                      className="border border-white/10 bg-[#060911]/80 px-3 py-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-zinc-100 capitalize">{p.phase}</span>
                        <span className="font-mono text-cyan-200">
                          {p.avgAccuracy !== null ? `${p.avgAccuracy.toFixed(1)}%` : '—'}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden bg-white/10">
                        <div
                          className="h-full bg-cyan-400"
                          style={{ width: `${p.avgAccuracy ?? 0}%` }}
                        />
                      </div>
                      <div className="mt-1.5 flex flex-wrap justify-between gap-2 font-mono text-[10px] text-zinc-400">
                        <span>{p.moves} moves</span>
                        <span>
                          Avg CP loss: {p.avgCpLoss !== null ? p.avgCpLoss.toFixed(0) : '—'}
                        </span>
                        <span>
                          {p.blunders}?? · {p.mistakes}? · {p.misses}×
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* 7. Opening Repertoire Performance Table */}
            <section className="border border-cyan-400/20 bg-[#0b1222]/85 p-4 backdrop-blur-md">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="text-xs font-bold tracking-wider text-cyan-100 uppercase">
                    Opening Repertoire ({sortedOpenings.length})
                  </h3>
                  {colorFilter === 'all' && (
                    <div
                      role="group"
                      aria-label="Filter openings by color"
                      className="inline-flex border border-white/15 bg-[#060911] p-0.5 text-[10px]"
                    >
                      {(['all', 'white', 'black'] as const).map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => setOpeningColorFilter(col)}
                          className={`px-2 py-0.5 font-semibold uppercase transition ${
                            openingColorFilter === col
                              ? 'bg-cyan-400/20 text-cyan-100'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {col}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <span className="text-[10px] text-zinc-400">
                  Click a row to filter those games in the Library
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/15 text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                      <th className="py-2 pr-3">Opening</th>
                      {(
                        [
                          ['games', 'Games'],
                          ['winPct', 'Win %'],
                          ['drawPct', 'Draw %'],
                          ['lossPct', 'Loss %'],
                          ['avgAccuracy', 'Avg Acc'],
                          ['avgElo', 'Avg Elo']
                        ] as const
                      ).map(([key, label]) => {
                        const active = openingSortKey === key;
                        return (
                          <th key={key} className="px-2 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => toggleOpeningSort(key)}
                              className={`inline-flex items-center gap-0.5 uppercase hover:text-cyan-200 ${
                                active ? 'text-cyan-200' : 'text-zinc-400'
                              }`}
                            >
                              {label}
                              {active &&
                                (openingSortDir === 'desc' ? (
                                  <ArrowDown className="h-3 w-3" />
                                ) : (
                                  <ArrowUp className="h-3 w-3" />
                                ))}
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {sortedOpenings.map((o) => (
                      <tr
                        key={o.key}
                        onClick={() => onOpenLibraryOpening(o.eco || o.opening)}
                        className="cursor-pointer transition hover:bg-cyan-500/10"
                      >
                        <td className="py-2 pr-3">
                          <span className="text-zinc-200">{o.opening}</span>
                        </td>
                        <td className="px-2 py-2 text-right font-mono text-zinc-200">{o.games}</td>
                        <td className="px-2 py-2 text-right font-mono text-emerald-300">
                          {o.winPct.toFixed(0)}%
                        </td>
                        <td className="px-2 py-2 text-right font-mono text-zinc-400">
                          {o.drawPct.toFixed(0)}%
                        </td>
                        <td className="px-2 py-2 text-right font-mono text-rose-300">
                          {o.lossPct.toFixed(0)}%
                        </td>
                        <td className="px-2 py-2 text-right font-mono text-cyan-200">
                          {o.avgAccuracy !== null ? `${o.avgAccuracy.toFixed(1)}%` : '—'}
                        </td>
                        <td className="px-2 py-2 text-right font-mono text-sky-200">
                          {o.avgElo ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
