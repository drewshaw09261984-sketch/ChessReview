export interface PlayerSettings {
  primaryPlayer: string | null;
  playerAliases: string[];
}

export interface PlayerCandidate {
  name: string;
  normalized: string;
  count: number;
}

export type PlayerGameResult = 'win' | 'loss' | 'draw' | 'unfinished';

export interface PlayerGameMatch {
  matched: boolean;
  color: 'white' | 'black' | null;
  result: PlayerGameResult;
}

const IGNORED_PLAYER_TOKENS = new Set([
  '',
  '?',
  '-',
  'unknown',
  'n/a',
  'na',
  'anonymous',
  'anon',
  'white',
  'black',
  'player',
  'player 1',
  'player 2',
  'computer',
  'cpu',
  'ai',
  'engine',
  'bot',
  'stockfish',
  'fairy-stockfish',
  'komodo',
  'lc0',
  'leela',
  'leela chess zero',
  'gnuchess',
  'crafty',
  'ethereal',
  'berserk',
  'koivisto',
  'rubichess',
  'weiss'
]);

const ENGINE_PREFIX_RE = /^(?:stockfish|fairy-stockfish|komodo|lc0|leela|gnuchess|crafty|engine|computer|bot)\b/i;

/**
 * Trim whitespace, collapse internal spaces, and preserve original casing for display.
 */
export function displayPlayerName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

/**
 * Normalize a player name for case-insensitive matching: trim, collapse spaces, lowercase.
 */
export function normalizePlayerName(name: string): string {
  return displayPlayerName(name).toLowerCase();
}

export function isIgnoredPlayerName(name: string): boolean {
  const normalized = normalizePlayerName(name);
  if (!normalized || IGNORED_PLAYER_TOKENS.has(normalized)) return true;
  if (/^\?+$/.test(normalized)) return true;
  if (ENGINE_PREFIX_RE.test(normalized)) return true;
  return false;
}

/**
 * Scan all games' White and Black tags and return candidate player names
 * ordered by number of games played (descending), preserving the most frequent display casing.
 */
export function detectPlayerCandidates(
  games: ReadonlyArray<{ white: string; black: string }>
): PlayerCandidate[] {
  const counts = new Map<string, { total: number; casings: Map<string, number> }>();

  const record = (rawName: string) => {
    const display = displayPlayerName(rawName);
    if (isIgnoredPlayerName(display)) return;
    const norm = display.toLowerCase();
    let entry = counts.get(norm);
    if (!entry) {
      entry = { total: 0, casings: new Map() };
      counts.set(norm, entry);
    }
    entry.total += 1;
    entry.casings.set(display, (entry.casings.get(display) ?? 0) + 1);
  };

  for (const game of games) {
    const wNorm = normalizePlayerName(game.white);
    const bNorm = normalizePlayerName(game.black);
    record(game.white);
    if (bNorm !== wNorm) {
      record(game.black);
    }
  }

  const candidates: PlayerCandidate[] = [];
  for (const [normalized, data] of counts) {
    let bestDisplay = normalized;
    let bestCount = -1;
    for (const [casing, c] of data.casings) {
      if (c > bestCount) {
        bestDisplay = casing;
        bestCount = c;
      }
    }
    candidates.push({
      name: bestDisplay,
      normalized,
      count: data.total
    });
  }

  candidates.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return candidates;
}

export function detectPrimaryPlayer(
  games: ReadonlyArray<{ white: string; black: string }>
): string | null {
  return detectPlayerCandidates(games)[0]?.name ?? null;
}

/**
 * Resolve the active tracked player:
 * If `configuredPrimary` is set and appears in at least one game, keep it (normalized display).
 * Otherwise fall back to auto-detection from the most frequent valid player name.
 */
export function resolveEffectivePrimaryPlayer(
  games: ReadonlyArray<{ white: string; black: string }>,
  configuredPrimary: string | null
): string | null {
  const candidates = detectPlayerCandidates(games);
  if (configuredPrimary) {
    const norm = normalizePlayerName(configuredPrimary);
    const found = candidates.find((c) => c.normalized === norm);
    if (found) return found.name;
  }
  return candidates[0]?.name ?? null;
}

/**
 * Classify a game relative to the tracked player + optional aliases.
 * Unfinished ('*') games are returned with result 'unfinished' so callers can exclude them from W/D/L %.
 */
export function classifyGameForPlayer(
  game: { white: string; black: string; result: string },
  primaryPlayer: string | null,
  aliases: readonly string[] = []
): PlayerGameMatch {
  const trackedSet = new Set<string>();
  if (primaryPlayer) {
    const n = normalizePlayerName(primaryPlayer);
    if (n) trackedSet.add(n);
  }
  for (const alias of aliases) {
    const n = normalizePlayerName(alias);
    if (n) trackedSet.add(n);
  }

  if (trackedSet.size === 0) {
    return { matched: false, color: null, result: 'unfinished' };
  }

  const whiteNorm = normalizePlayerName(game.white);
  const blackNorm = normalizePlayerName(game.black);
  const isWhite = trackedSet.has(whiteNorm);
  const isBlack = trackedSet.has(blackNorm);

  if (!isWhite && !isBlack) {
    return { matched: false, color: null, result: 'unfinished' };
  }

  const color: 'white' | 'black' = isWhite ? 'white' : 'black';
  const rawResult = game.result.trim();

  if (rawResult === '1-0') {
    return { matched: true, color, result: color === 'white' ? 'win' : 'loss' };
  }
  if (rawResult === '0-1') {
    return { matched: true, color, result: color === 'black' ? 'win' : 'loss' };
  }
  if (rawResult === '1/2-1/2') {
    return { matched: true, color, result: 'draw' };
  }
  return { matched: true, color, result: 'unfinished' };
}
