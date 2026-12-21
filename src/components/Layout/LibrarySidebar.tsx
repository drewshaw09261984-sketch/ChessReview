import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, Library, Loader2, Minus, Plus, Search } from 'lucide-react';
import type { LibraryGameItem } from '../../../shared/types';

interface LibrarySidebarProps {
  isOpen: boolean;
  games: readonly LibraryGameItem[];
  activeGameId: number | null;
  externalFilterQuery?: string;
  onExternalFilterConsumed?: () => void;
  onClose: () => void;
  onOpenImport: () => void;
  onSelectGame: (gameId: number) => void;
  onDeleteGame: (gameId: number) => void;
  deleteDisabled?: boolean;
}

export function filterLibraryGames(
  games: readonly LibraryGameItem[],
  query: string
): LibraryGameItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...games];
  return games.filter(
    (g) =>
      g.white.toLowerCase().includes(q) ||
      g.black.toLowerCase().includes(q) ||
      g.opening.toLowerCase().includes(q) ||
      g.eco.toLowerCase().includes(q) ||
      g.source.toLowerCase().includes(q)
  );
}

export function LibrarySidebar({
  isOpen,
  games,
  activeGameId,
  externalFilterQuery,
  onExternalFilterConsumed,
  onClose,
  onOpenImport,
  onSelectGame,
  onDeleteGame,
  deleteDisabled = false
}: LibrarySidebarProps) {
  const [filterQuery, setFilterQuery] = useState('');

  useEffect(() => {
    if (externalFilterQuery !== undefined && externalFilterQuery !== '') {
      setFilterQuery(externalFilterQuery);
      onExternalFilterConsumed?.();
    }
  }, [externalFilterQuery, onExternalFilterConsumed]);

  const filtered = useMemo(() => filterLibraryGames(games, filterQuery), [games, filterQuery]);

  if (!isOpen) return null;

  return (
    <aside
      data-testid="library-sidebar"
      className="absolute inset-y-0 left-0 z-30 flex min-w-0 shrink-0 flex-col border-r border-cyan-400/20 bg-[#080d19]/95 p-3 backdrop-blur-md min-[1080px]:relative min-[1080px]:z-auto"
    >
      <div className="relative mb-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-cyan-400/15 pb-2">
        <span className="col-start-2 inline-flex items-center gap-2 text-xs font-bold tracking-wider text-cyan-200 uppercase">
          <Library className="h-4 w-4 text-cyan-300" />
          Library ({games.length})
        </span>
        <div className="col-start-3 flex items-center justify-self-end gap-1">
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1 rounded-md border border-cyan-400/35 bg-cyan-500/15 px-2 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/25"
          >
            <Plus className="h-3 w-3" />
            Import
          </button>
          <button
            type="button"
            title="Collapse sidebar"
            onClick={onClose}
            className="rounded-md border border-white/10 p-1 text-zinc-400 hover:text-zinc-100"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-zinc-500" />
        <input
          data-testid="library-filter-input"
          type="text"
          value={filterQuery}
          onChange={(e) => setFilterQuery(e.target.value)}
          placeholder="Filter player or opening…"
          className="w-full rounded-lg border border-cyan-400/20 bg-[#060911]/90 py-1.5 pr-3 pl-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-400 focus:outline-none"
        />
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto pr-1">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-cyan-400/20 bg-[#060911]/60 p-4 text-center text-xs text-zinc-500">
            {games.length === 0 ? 'No saved games yet. Click Import to add games.' : 'No games match filter.'}
          </div>
        ) : (
          filtered.map((item) => {
            const isActive = activeGameId === item.id;
            return (
              <div
                key={item.id}
                className={`relative w-full rounded-xl border transition ${
                  isActive
                    ? 'border-cyan-400/60 bg-cyan-500/15 shadow-[0_0_14px_rgba(0,240,255,0.14)]'
                    : 'border-white/10 bg-[#0b1222]/80 hover:border-cyan-400/35'
                }`}
              >
                <button
                  type="button"
                  data-testid={`library-game-${item.id}`}
                  onClick={() => onSelectGame(item.id)}
                  className="w-full rounded-xl p-2.5 pb-10 text-left"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="rounded border border-white/10 bg-[#060911] px-1.5 py-0.5 font-mono uppercase text-cyan-300/80">
                      {item.source}
                    </span>
                    <span className="font-mono text-zinc-400">
                      {item.result} {item.playedAt ? `• ${item.playedAt}` : ''}
                    </span>
                  </div>

                  <div className="mt-1.5 truncate text-xs font-semibold text-zinc-100">
                    {item.white} <span className="text-zinc-500">vs</span> {item.black}
                  </div>

                  <div className="mt-0.5 truncate text-[11px] text-zinc-400">
                    {item.eco ? `${item.eco} • ` : ''}
                    {item.opening || 'Unclassified Opening'}
                  </div>

                  {item.whiteAcc !== null && item.blackAcc !== null ? (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="rounded border border-cyan-400/30 bg-[#060911] px-1.5 py-0.5 font-mono text-cyan-200">
                        W {item.whiteAcc.toFixed(1)}%
                        {item.whiteEloEstimate !== null ? ` (${item.whiteEloEstimate})` : ''}
                      </span>
                      <span className="rounded border border-sky-400/30 bg-[#060911] px-1.5 py-0.5 font-mono text-sky-200">
                        B {item.blackAcc.toFixed(1)}%
                        {item.blackEloEstimate !== null ? ` (${item.blackEloEstimate})` : ''}
                      </span>
                    </div>
                  ) : item.reviewStatus === 'reviewing' ? (
                    <div className="mt-2 inline-flex items-center gap-1 text-[10px] text-cyan-300">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Analyzing…
                    </div>
                  ) : item.reviewStatus === 'error' ? (
                    <div className="mt-2 text-[10px] text-rose-300" title={item.reviewError ?? undefined}>
                      Review failed
                    </div>
                  ) : (
                    <div className="mt-2 text-[10px] text-zinc-500">Queued for review</div>
                  )}
                </button>
                <button
                  type="button"
                  data-testid={`delete-library-game-${item.id}`}
                  aria-label={`Delete ${item.white} vs ${item.black}`}
                  title="Delete game"
                  disabled={deleteDisabled}
                  onClick={(event) => {
                    event.stopPropagation();
                    onDeleteGame(item.id);
                  }}
                  className="absolute right-2 bottom-2 inline-flex h-6 w-6 items-center justify-center rounded-md border border-rose-400/35 bg-[#060911] text-rose-300 transition hover:border-rose-300 hover:bg-rose-500/15 hover:text-rose-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Minus className="h-4 w-4" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
