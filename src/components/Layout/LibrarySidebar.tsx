import { useEffect, useMemo, useState } from 'react';
import { Loader2, Minus } from 'lucide-react';
import type { LibraryGameItem } from '../../../shared/types';
import { NotchPlate } from './StitchChrome';

interface LibrarySidebarProps {
  isOpen: boolean;
  games: readonly LibraryGameItem[];
  activeGameId: number | null;
  playerName?: string | null;
  playerAliases?: readonly string[];
  externalFilterQuery?: string;
  onExternalFilterConsumed?: () => void;
  onClose: () => void;
  onOpenImport: () => void;
  onSelectGame: (gameId: number) => void;
  onDeleteGame: (gameId: number) => void;
  deleteDisabled?: boolean;
}

function formatGameDate(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = /^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})$/.exec(trimmed);
  if (match) {
    const [, yyyy, mm, dd] = match;
    return `${mm!.padStart(2, '0')}/${dd!.padStart(2, '0')}/${yyyy}`;
  }
  return trimmed;
}

function getResultColorClass(
  item: LibraryGameItem,
  playerKeys: Set<string>
): string {
  if (playerKeys.size === 0) return 'text-zinc-400';
  const whiteKey = item.white.trim().toLowerCase();
  const blackKey = item.black.trim().toLowerCase();
  const isWhite = playerKeys.has(whiteKey);
  const isBlack = playerKeys.has(blackKey);
  if (isWhite === isBlack) return 'text-zinc-400';
  if (item.result === '1-0') return isWhite ? 'text-emerald-400' : 'text-rose-400';
  if (item.result === '0-1') return isBlack ? 'text-emerald-400' : 'text-rose-400';
  return 'text-zinc-400';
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
  playerName,
  playerAliases,
  externalFilterQuery,
  onExternalFilterConsumed,
  onOpenImport,
  onSelectGame,
  onDeleteGame,
  deleteDisabled = false
}: LibrarySidebarProps) {
  const [filterQuery, setFilterQuery] = useState('');

  const playerKeys = useMemo(() => {
    const keys = new Set<string>();
    if (playerName?.trim()) keys.add(playerName.trim().toLowerCase());
    if (playerAliases) {
      for (const alias of playerAliases) {
        if (alias.trim()) keys.add(alias.trim().toLowerCase());
      }
    }
    return keys;
  }, [playerName, playerAliases]);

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
      className="razor-frame absolute inset-y-0 left-0 z-30 flex min-h-0 min-w-0 shrink-0 flex-col min-[1080px]:relative min-[1080px]:z-auto"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-2.5 p-2.5">
        <div className="flex items-start justify-center">
          <NotchPlate label="LIBRARY" width={156} fontSize={11.5} letterSpacing={2.2} compact={false} />
        </div>

        <div className="flex items-center gap-1.5">
          <input
            data-testid="library-filter-input"
            type="text"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder="Search..."
            className="stitch-search-input min-w-0 flex-1"
          />
          <button
            type="button"
            onClick={onOpenImport}
            className="stitch-mini-btn shrink-0"
          >
            + Import
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-1 pt-0.5 pb-1">
          {filtered.length === 0 ? (
            <div className="pgn-card p-4 text-center text-[11px] text-zinc-500">
              {games.length === 0
                ? 'No saved games yet. Click + Import to add games.'
                : 'No games match filter.'}
            </div>
          ) : (
            filtered.map((item) => {
              const isActive = activeGameId === item.id;
              const formattedDate = formatGameDate(item.playedAt);
              const resultColor = getResultColorClass(item, playerKeys);
              return (
                <div
                  key={item.id}
                  className={`pgn-card group relative w-full ${isActive ? 'active' : ''}`}
                >
                  <button
                    type="button"
                    data-testid={`library-game-${item.id}`}
                    onClick={() => onSelectGame(item.id)}
                    className="relative z-[8] flex w-full flex-col gap-1 px-2.5 py-2 text-left"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[9.5px] text-zinc-500">
                      <span className="pgn-tag uppercase">{item.source}</span>
                      <div className="flex items-center gap-1.5">
                        <span className={`font-semibold ${resultColor}`}>{item.result}</span>
                        {formattedDate ? (
                          <span className="pgn-tag">{formattedDate}</span>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-0.5 truncate text-[11px] font-semibold text-zinc-100">
                      {item.white} <span className="font-normal text-zinc-400">vs</span> {item.black}
                    </div>

                    <div className="truncate text-[10px] text-zinc-400">
                      {item.opening || 'Unclassified Opening'}
                    </div>

                    <div className="mt-0.5 flex items-center justify-between gap-1.5 pr-6">
                      {item.whiteAcc !== null && item.blackAcc !== null ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="stitch-acc-pill">
                            W {item.whiteAcc.toFixed(1)}%
                            {item.whiteEloEstimate !== null ? ` (${item.whiteEloEstimate})` : ''}
                          </span>
                          <span className="stitch-acc-pill">
                            B {item.blackAcc.toFixed(1)}%
                            {item.blackEloEstimate !== null ? ` (${item.blackEloEstimate})` : ''}
                          </span>
                        </div>
                      ) : item.reviewStatus === 'reviewing' ? (
                        <div className="inline-flex items-center gap-1 text-[10px] text-cyan-300">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Analyzing…
                        </div>
                      ) : item.reviewStatus === 'error' ? (
                        <div
                          className="text-[10px] text-rose-300"
                          title={item.reviewError ?? undefined}
                        >
                          Review failed
                        </div>
                      ) : (
                        <div className="text-[10px] text-zinc-500">Queued for review</div>
                      )}
                    </div>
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
                    className="absolute right-1.5 bottom-1.5 z-[9] inline-flex h-4 w-4 items-center justify-center border border-rose-400/30 bg-[#06090e] text-rose-300 opacity-50 transition hover:border-rose-300 hover:bg-rose-500/20 hover:opacity-100 disabled:cursor-not-allowed disabled:opacity-25 group-hover:opacity-90"
                  >
                    <Minus className="h-1.5 w-1.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
}
