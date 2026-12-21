import { createEmptyMoveClassCounts } from './accuracy';
import {
  classifyGameForPlayer,
  detectPlayerCandidates,
  resolveEffectivePrimaryPlayer
} from './playerIdentity';
import type {
  CoachingInsight,
  ColorStatBreakdown,
  GamePhase,
  MoveClass,
  OpeningStatRow,
  PhaseStatBreakdown,
  PlayerStatsSnapshot,
  ReviewedGameStatsInput,
  StatsFilter,
  StatsGamePoint,
  TimeControlCategory
} from './types';

export interface LibraryCoverageGame {
  id: number;
  white: string;
  black: string;
  result: string;
  playedAt: string;
  timeControl: TimeControlCategory;
  reviewStatus: 'pending' | 'reviewing' | 'complete' | 'error';
}

const MOVE_CLASSES: readonly MoveClass[] = [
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

const PHASES: readonly GamePhase[] = ['opening', 'middlegame', 'endgame'];

function parsePlayedAtMs(playedAt: string): number | null {
  if (!playedAt) return null;
  const normalized = playedAt.trim().replace(/\./g, '-');
  const t = Date.parse(normalized);
  return Number.isFinite(t) ? t : null;
}

function emptyColorBreakdown(): ColorStatBreakdown {
  return {
    games: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    unfinished: 0,
    winPct: 0,
    drawPct: 0,
    lossPct: 0,
    avgAccuracy: null,
    avgElo: null,
    moves: 0,
    blunderRatePerGame: 0,
    mistakeRatePerGame: 0
  };
}

function finalizeColorBreakdown(
  raw: ColorStatBreakdown,
  accSum: number,
  accCount: number,
  eloSum: number,
  eloCount: number,
  blunders: number,
  mistakes: number
): ColorStatBreakdown {
  const finished = raw.wins + raw.draws + raw.losses;
  return {
    ...raw,
    winPct: finished > 0 ? (raw.wins / finished) * 100 : 0,
    drawPct: finished > 0 ? (raw.draws / finished) * 100 : 0,
    lossPct: finished > 0 ? (raw.losses / finished) * 100 : 0,
    avgAccuracy: accCount > 0 ? accSum / accCount : null,
    avgElo: eloCount > 0 ? Math.round(eloSum / eloCount) : null,
    blunderRatePerGame: raw.games > 0 ? blunders / raw.games : 0,
    mistakeRatePerGame: raw.games > 0 ? mistakes / raw.games : 0
  };
}

function buildInsights(params: {
  byColor: { white: ColorStatBreakdown; black: ColorStatBreakdown };
  phases: PhaseStatBreakdown[];
  openings: OpeningStatRow[];
  timeline: StatsGamePoint[];
}): CoachingInsight[] {
  const insights: CoachingInsight[] = [];
  const { byColor, phases, openings, timeline } = params;

  // 1. White vs Black accuracy gap
  if (
    byColor.white.games >= 2 &&
    byColor.black.games >= 2 &&
    byColor.white.avgAccuracy !== null &&
    byColor.black.avgAccuracy !== null
  ) {
    const gap = byColor.white.avgAccuracy - byColor.black.avgAccuracy;
    if (Math.abs(gap) >= 3) {
      const stronger = gap > 0 ? 'White' : 'Black';
      const weaker = gap > 0 ? 'Black' : 'White';
      insights.push({
        id: 'color-gap',
        severity: Math.abs(gap) >= 6 ? 'warn' : 'info',
        title: `${weaker} lags ${stronger} by ${Math.abs(gap).toFixed(1)}% accuracy`,
        detail: `${stronger}: ${Math.max(byColor.white.avgAccuracy, byColor.black.avgAccuracy).toFixed(1)}% vs ${weaker}: ${Math.min(byColor.white.avgAccuracy, byColor.black.avgAccuracy).toFixed(1)}%.`
      });
    }
  }

  // 2. Worst-performing opening with >= 3 games
  const eligibleOpenings = openings.filter((o) => o.games >= 3 && o.avgAccuracy !== null);
  if (eligibleOpenings.length > 0) {
    const worst = [...eligibleOpenings].sort((a, b) => (a.avgAccuracy ?? 100) - (b.avgAccuracy ?? 100))[0]!;
    insights.push({
      id: 'weakest-opening',
      severity: (worst.avgAccuracy ?? 100) < 70 || worst.winPct < 35 ? 'warn' : 'info',
      title: `Leak in ${worst.eco ? `${worst.eco} ` : ''}${worst.opening}`,
      detail: `${worst.games} games • ${worst.winPct.toFixed(0)}% win rate • ${(worst.avgAccuracy ?? 0).toFixed(1)}% avg accuracy.`
    });

    const best = [...eligibleOpenings].sort((a, b) => (b.avgAccuracy ?? 0) - (a.avgAccuracy ?? 0))[0]!;
    if (best.key !== worst.key && (best.avgAccuracy ?? 0) - (worst.avgAccuracy ?? 0) >= 4) {
      insights.push({
        id: 'strongest-opening',
        severity: 'good',
        title: `Strongest: ${best.eco ? `${best.eco} ` : ''}${best.opening}`,
        detail: `${best.games} games • ${best.winPct.toFixed(0)}% win rate • ${(best.avgAccuracy ?? 0).toFixed(1)}% avg accuracy.`
      });
    }
  }

  // 3. Phase with highest blunder + miss + mistake rate
  const eligiblePhases = phases.filter((p) => p.moves >= 10);
  if (eligiblePhases.length > 0) {
    const worstPhase = [...eligiblePhases].sort((a, b) => b.errorRatePct - a.errorRatePct)[0]!;
    if (worstPhase.errorRatePct > 0) {
      const label = worstPhase.phase.charAt(0).toUpperCase() + worstPhase.phase.slice(1);
      insights.push({
        id: 'worst-phase',
        severity: worstPhase.errorRatePct >= 14 ? 'warn' : 'info',
        title: `${label} is your highest error phase`,
        detail: `${worstPhase.errorRatePct.toFixed(1)}% blunder/mistake/miss rate across ${worstPhase.moves} moves (${worstPhase.blunders} blunders, ${worstPhase.misses} misses).`
      });
    }
  }

  // 4. Recent accuracy trend (last 5 vs prior 5)
  if (timeline.length >= 6) {
    const recent = timeline.slice(-5);
    const prior = timeline.slice(-10, -5);
    if (prior.length >= 2) {
      const recentAvg = recent.reduce((s, g) => s + g.accuracy, 0) / recent.length;
      const priorAvg = prior.reduce((s, g) => s + g.accuracy, 0) / prior.length;
      const diff = recentAvg - priorAvg;
      if (Math.abs(diff) >= 2.5) {
        insights.push({
          id: 'recent-trend',
          severity: diff > 0 ? 'good' : 'warn',
          title: diff > 0 ? `Accuracy climbing (+${diff.toFixed(1)}%)` : `Recent accuracy dip (${diff.toFixed(1)}%)`,
          detail: `Last ${recent.length} games avg ${recentAvg.toFixed(1)}% vs prior ${prior.length} games avg ${priorAvg.toFixed(1)}%.`
        });
      }
    }
  }

  return insights;
}

/**
 * Pure aggregation of Overall Player Stats strictly from reviewed (complete) games
 * matching the tracked player/aliases, using ONLY the tracked player's moves.
 */
export function computePlayerStats(
  libraryGames: readonly LibraryCoverageGame[],
  reviewedGames: readonly ReviewedGameStatsInput[],
  filter: StatsFilter,
  nowMs: number = Date.now()
): PlayerStatsSnapshot {
  const candidates = detectPlayerCandidates(libraryGames);
  const trackedPlayer = resolveEffectivePrimaryPlayer(libraryGames, filter.player);
  const aliases = filter.aliases;

  // Helper to apply date / color / timeControl filters (excluding lastN which is applied after sort)
  const cutoffMs =
    filter.timeRange === '7d'
      ? nowMs - 7 * 24 * 60 * 60 * 1000
      : filter.timeRange === '30d'
        ? nowMs - 30 * 24 * 60 * 60 * 1000
        : null;

  const passesBaseFilters = (
    item: { white: string; black: string; result: string; playedAt: string; timeControl: TimeControlCategory }
  ) => {
    const match = classifyGameForPlayer(item, trackedPlayer, aliases);
    if (!match.matched || !match.color) return null;
    if (filter.color !== 'all' && match.color !== filter.color) return null;
    if (filter.timeControl !== 'all' && item.timeControl !== filter.timeControl) return null;
    if (cutoffMs !== null) {
      const t = parsePlayedAtMs(item.playedAt);
      if (t === null || t < cutoffMs) return null;
    }
    return match;
  };

  // Coverage counts across ALL library games matching player + filters
  const coverageMatches: Array<{ game: LibraryCoverageGame; sortKey: number }> = [];
  for (const g of libraryGames) {
    if (!passesBaseFilters(g)) continue;
    coverageMatches.push({
      game: g,
      sortKey: parsePlayedAtMs(g.playedAt) ?? g.id
    });
  }
  coverageMatches.sort((a, b) => a.sortKey - b.sortKey || a.game.id - b.game.id);

  const lastN =
    filter.timeRange === 'last10'
      ? 10
      : filter.timeRange === 'last25'
        ? 25
        : filter.timeRange === 'last50'
          ? 50
          : null;

  const slicedCoverage = lastN !== null ? coverageMatches.slice(-lastN) : coverageMatches;
  const allowedGameIds = new Set(slicedCoverage.map((m) => m.game.id));
  const matchingGamesTotal = slicedCoverage.length;
  const matchingFailedGames = slicedCoverage.filter((m) => m.game.reviewStatus === 'error').length;

  // Filter reviewed games to matched + allowed window
  const matchedReviewed: Array<{
    game: ReviewedGameStatsInput;
    color: 'white' | 'black';
    result: 'win' | 'loss' | 'draw' | 'unfinished';
    sortKey: number;
  }> = [];

  for (const rg of reviewedGames) {
    if (!allowedGameIds.has(rg.gameId)) continue;
    const match = passesBaseFilters(rg);
    if (!match || !match.color) continue;
    matchedReviewed.push({
      game: rg,
      color: match.color,
      result: match.result,
      sortKey: parsePlayedAtMs(rg.playedAt) ?? rg.gameId
    });
  }

  // Chronological order (oldest -> newest) for trend chart
  matchedReviewed.sort((a, b) => a.sortKey - b.sortKey || a.game.gameId - b.game.gameId);

  const classCounts = createEmptyMoveClassCounts();
  let totalAccSum = 0;
  let totalWeightedAccSum = 0;
  let totalPlayerMoves = 0;
  let totalEloSum = 0;
  let totalEloCount = 0;

  let wins = 0;
  let draws = 0;
  let losses = 0;
  let unfinished = 0;

  const whiteRaw = emptyColorBreakdown();
  let wAccSum = 0;
  let wEloSum = 0;
  let wEloCount = 0;
  let wBlunders = 0;
  let wMistakes = 0;

  const blackRaw = emptyColorBreakdown();
  let bAccSum = 0;
  let bEloSum = 0;
  let bEloCount = 0;
  let bBlunders = 0;
  let bMistakes = 0;

  const phaseAgg: Record<
    GamePhase,
    {
      moves: number;
      accSum: number;
      accCount: number;
      cpLossSum: number;
      cpLossCount: number;
      blunders: number;
      mistakes: number;
      misses: number;
    }
  > = {
    opening: { moves: 0, accSum: 0, accCount: 0, cpLossSum: 0, cpLossCount: 0, blunders: 0, mistakes: 0, misses: 0 },
    middlegame: { moves: 0, accSum: 0, accCount: 0, cpLossSum: 0, cpLossCount: 0, blunders: 0, mistakes: 0, misses: 0 },
    endgame: { moves: 0, accSum: 0, accCount: 0, cpLossSum: 0, cpLossCount: 0, blunders: 0, mistakes: 0, misses: 0 }
  };

  const openingMap = new Map<
    string,
    {
      eco: string;
      opening: string;
      games: number;
      wins: number;
      draws: number;
      losses: number;
      accSum: number;
      eloSum: number;
      eloCount: number;
    }
  >();
  const openingMapWhite = new Map(openingMap);
  const openingMapBlack = new Map(openingMap);

  const timeline: StatsGamePoint[] = [];

  for (const item of matchedReviewed) {
    const { game, color, result } = item;
    const isWhite = color === 'white';

    // Strictly player's own side stats — never opponent moves
    const acc = isWhite ? game.whiteAcc : game.blackAcc;
    const moveCount = isWhite ? game.whiteMoveCount : game.blackMoveCount;
    const elo = isWhite ? game.whiteEloEstimate : game.blackEloEstimate;
    const counts = isWhite ? game.whiteCounts : game.blackCounts;
    const phaseAcc = isWhite ? game.whitePhaseAcc : game.blackPhaseAcc;
    const phaseCounts = isWhite ? game.whitePhaseCounts : game.blackPhaseCounts;
    const opponent = isWhite ? game.black : game.white;

    totalAccSum += acc;
    totalWeightedAccSum += acc * moveCount;
    totalPlayerMoves += moveCount;
    if (elo !== null) {
      totalEloSum += elo;
      totalEloCount += 1;
    }

    if (result === 'win') wins++;
    else if (result === 'draw') draws++;
    else if (result === 'loss') losses++;
    else unfinished++;

    for (const cls of MOVE_CLASSES) {
      classCounts[cls] += counts[cls];
    }

    const cRaw = isWhite ? whiteRaw : blackRaw;
    cRaw.games += 1;
    cRaw.moves += moveCount;
    if (result === 'win') cRaw.wins += 1;
    else if (result === 'draw') cRaw.draws += 1;
    else if (result === 'loss') cRaw.losses += 1;
    else cRaw.unfinished += 1;

    if (isWhite) {
      wAccSum += acc;
      if (elo !== null) {
        wEloSum += elo;
        wEloCount += 1;
      }
      wBlunders += counts.blunder;
      wMistakes += counts.mistake;
    } else {
      bAccSum += acc;
      if (elo !== null) {
        bEloSum += elo;
        bEloCount += 1;
      }
      bBlunders += counts.blunder;
      bMistakes += counts.mistake;
    }

    for (const phase of PHASES) {
      const p = phaseAgg[phase];
      const pc = phaseCounts[phase];
      const pa = phaseAcc[phase];
      p.moves += pc.moves;
      p.blunders += pc.blunders;
      p.mistakes += pc.mistakes;
      p.misses += pc.misses;
      p.cpLossSum += pc.cpLossSum;
      p.cpLossCount += pc.cpLossCount;
      if (pa !== null) {
        p.accSum += pa;
        p.accCount += 1;
      }
    }

    const eco = game.eco.trim();
    const openingName = game.opening.trim() || 'Unclassified Opening';
    const openingKey = `${eco}|${openingName}`;

    const recordOpening = (
      targetMap: typeof openingMap
    ) => {
      let oEntry = targetMap.get(openingKey);
      if (!oEntry) {
        oEntry = {
          eco,
          opening: openingName,
          games: 0,
          wins: 0,
          draws: 0,
          losses: 0,
          accSum: 0,
          eloSum: 0,
          eloCount: 0
        };
        targetMap.set(openingKey, oEntry);
      }
      oEntry.games += 1;
      if (result === 'win') oEntry.wins += 1;
      else if (result === 'draw') oEntry.draws += 1;
      else if (result === 'loss') oEntry.losses += 1;
      oEntry.accSum += acc;
      if (elo !== null) {
        oEntry.eloSum += elo;
        oEntry.eloCount += 1;
      }
    };

    recordOpening(openingMap);
    recordOpening(isWhite ? openingMapWhite : openingMapBlack);

    timeline.push({
      gameId: game.gameId,
      reviewId: game.reviewId,
      playedAt: game.playedAt,
      opponent,
      color,
      result,
      eco,
      opening: openingName,
      accuracy: acc,
      eloEstimate: elo
    });
  }

  const reviewedCount = matchedReviewed.length;
  const finishedCount = wins + draws + losses;

  // Recent Elo trend delta: compare avg of last 5 Elo-eligible games vs prior 5
  const eloPoints = timeline.filter((t): t is StatsGamePoint & { eloEstimate: number } => t.eloEstimate !== null);
  let eloTrendDelta: number | null = null;
  if (eloPoints.length >= 4) {
    const recentSlice = eloPoints.slice(-5);
    const priorSlice = eloPoints.slice(Math.max(0, eloPoints.length - 10), Math.max(0, eloPoints.length - 5));
    if (priorSlice.length > 0) {
      const recentAvg = recentSlice.reduce((s, p) => s + p.eloEstimate, 0) / recentSlice.length;
      const priorAvg = priorSlice.reduce((s, p) => s + p.eloEstimate, 0) / priorSlice.length;
      eloTrendDelta = Math.round(recentAvg - priorAvg);
    }
  }

  const classifications = {} as Record<MoveClass, { count: number; pct: number; perGame: number }>;
  for (const cls of MOVE_CLASSES) {
    const count = classCounts[cls];
    classifications[cls] = {
      count,
      pct: totalPlayerMoves > 0 ? (count / totalPlayerMoves) * 100 : 0,
      perGame: reviewedCount > 0 ? count / reviewedCount : 0
    };
  }

  const byColor = {
    white: finalizeColorBreakdown(whiteRaw, wAccSum, whiteRaw.games, wEloSum, wEloCount, wBlunders, wMistakes),
    black: finalizeColorBreakdown(blackRaw, bAccSum, blackRaw.games, bEloSum, bEloCount, bBlunders, bMistakes)
  };

  const phases: PhaseStatBreakdown[] = PHASES.map((phase) => {
    const p = phaseAgg[phase];
    const errors = p.blunders + p.mistakes + p.misses;
    return {
      phase,
      moves: p.moves,
      avgAccuracy: p.accCount > 0 ? p.accSum / p.accCount : null,
      avgCpLoss: p.cpLossCount > 0 ? p.cpLossSum / p.cpLossCount : null,
      blunders: p.blunders,
      mistakes: p.mistakes,
      misses: p.misses,
      errorRatePct: p.moves > 0 ? (errors / p.moves) * 100 : 0
    };
  });

  const finalizeOpenings = (sourceMap: typeof openingMap): OpeningStatRow[] => {
    const rows: OpeningStatRow[] = [];
    for (const [key, o] of sourceMap) {
      const oFinished = o.wins + o.draws + o.losses;
      rows.push({
        key,
        eco: o.eco,
        opening: o.opening,
        games: o.games,
        wins: o.wins,
        draws: o.draws,
        losses: o.losses,
        winPct: oFinished > 0 ? (o.wins / oFinished) * 100 : 0,
        drawPct: oFinished > 0 ? (o.draws / oFinished) * 100 : 0,
        lossPct: oFinished > 0 ? (o.losses / oFinished) * 100 : 0,
        avgAccuracy: o.games > 0 ? o.accSum / o.games : null,
        avgElo: o.eloCount > 0 ? Math.round(o.eloSum / o.eloCount) : null
      });
    }
    rows.sort((a, b) => b.games - a.games || (b.avgAccuracy ?? 0) - (a.avgAccuracy ?? 0));
    return rows;
  };

  const openings = finalizeOpenings(openingMap);
  const openingsWhite = finalizeOpenings(openingMapWhite);
  const openingsBlack = finalizeOpenings(openingMapBlack);

  const insights = buildInsights({ byColor, phases, openings, timeline });

  return {
    trackedPlayer,
    aliases,
    candidates,
    totalLibraryGames: libraryGames.length,
    matchingGamesTotal,
    matchingReviewedGames: reviewedCount,
    matchingFailedGames,
    reviewedPlayerMoves: totalPlayerMoves,
    overallAccuracy: reviewedCount > 0 ? totalAccSum / reviewedCount : null,
    moveWeightedAccuracy: totalPlayerMoves > 0 ? totalWeightedAccSum / totalPlayerMoves : null,
    estimatedElo: totalEloCount > 0 ? Math.round(totalEloSum / totalEloCount) : null,
    eloTrendDelta,
    record: {
      wins,
      draws,
      losses,
      unfinished,
      winPct: finishedCount > 0 ? (wins / finishedCount) * 100 : 0,
      drawPct: finishedCount > 0 ? (draws / finishedCount) * 100 : 0,
      lossPct: finishedCount > 0 ? (losses / finishedCount) * 100 : 0
    },
    timeline,
    classifications,
    byColor,
    phases,
    openings,
    openingsByColor: {
      all: openings,
      white: openingsWhite,
      black: openingsBlack
    },
    insights
  };
}
