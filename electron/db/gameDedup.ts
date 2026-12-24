import { createHash } from 'node:crypto';
import { Chess } from 'chess.js';
import { normalizePlayerName } from '../../shared/playerIdentity';

export function extractPgnHeaderValue(pgn: string, headerName: string): string | null {
  const re = new RegExp(`^\\s*\\[${headerName}\\s+"([^"]*)"\\]\\s*$`, 'im');
  const match = re.exec(pgn);
  return match?.[1]?.trim() ?? null;
}

/**
 * Normalize a specific per-game URL by lowercasing host, stripping query/hash/trailing slash.
 * Rejects generic site names/roots like "Chess.com" or "https://lichess.org/".
 */
export function normalizeSourceGameUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  let pathname = parsed.pathname.replace(/\/+$/, '');
  if (!pathname || pathname === '/') return null;

  // Require a specific game path/ID for known hosts so generic URLs never collide.
  if (host === 'chess.com') {
    const isGameUrl =
      /^\/(?:game\/(?:(?:live|daily)\/)?\d+|live\/game\/\d+|analysis\/game\/(?:(?:live|daily)\/)?\d+)$/i.test(
        pathname
      );
    if (!isGameUrl) return null;
    pathname = pathname.toLowerCase();
  } else if (host === 'lichess.org') {
    const isGameUrl = /^\/[a-zA-Z0-9]{8,12}(?:\/(?:white|black))?$/.test(pathname);
    if (!isGameUrl) return null;
    // Strip optional trailing /white or /black perspective suffix so both map to the same game
    pathname = pathname.replace(/\/(?:white|black)$/i, '');
  } else {
    // For other hosts, require at least one segment containing digits or a long alphanumeric ID
    const lastSeg = pathname.split('/').filter(Boolean).pop() ?? '';
    if (!(/\d{4,}/.test(lastSeg) || /^[a-zA-Z0-9_-]{8,}$/.test(lastSeg))) {
      return null;
    }
  }

  return `${parsed.protocol.toLowerCase()}//${host}${pathname}`;
}

/**
 * Extract a canonical unique game URL from explicit URL, PGN Link, or PGN Site
 * (Site is ONLY accepted when it is a per-game URL containing an ID).
 */
export function extractCanonicalSourceGameUrl(
  pgn: string,
  explicitUrl?: string | null
): string | null {
  const fromExplicit = normalizeSourceGameUrl(explicitUrl);
  if (fromExplicit) return fromExplicit;

  const fromLink = normalizeSourceGameUrl(extractPgnHeaderValue(pgn, 'Link'));
  if (fromLink) return fromLink;

  const fromSite = normalizeSourceGameUrl(extractPgnHeaderValue(pgn, 'Site'));
  if (fromSite) return fromSite;

  return null;
}

/**
 * Normalize a PGN date to YYYY.MM.DD, or '' if missing or unknown (e.g. "????.??.??").
 */
export function normalizePgnDate(rawDate: string | null | undefined): string {
  if (!rawDate) return '';
  const trimmed = rawDate.trim();
  if (!trimmed || trimmed.includes('?')) return '';
  const m = /^(\d{4})[.\-/](\d{2})[.\-/](\d{2})/.exec(trimmed);
  if (!m) return '';
  return `${m[1]}.${m[2]}.${m[3]}`;
}

/**
 * Fallback movetext stripper if chess.js fails to parse a non-standard PGN.
 * Strips comments {...}, variations (...), line comments ;..., NAGs $N, move numbers, and trailing results.
 */
function stripMovetextFallback(raw: string): string {
  // Remove header lines
  let body = raw
    .split(/\r?\n/)
    .filter((line) => !/^\s*\[[^\]]*\]\s*$/.test(line))
    .join(' ');

  // Remove ; line comments
  body = raw.includes(';')
    ? raw
        .split(/\r?\n/)
        .filter((line) => !/^\s*\[[^\]]*\]\s*$/.test(line))
        .map((line) => {
          const idx = line.indexOf(';');
          return idx >= 0 ? line.slice(0, idx) : line;
        })
        .join(' ')
    : body;

  // Strip nested {...} and (...) while walking characters
  let out = '';
  let braceDepth = 0;
  let parenDepth = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    if (ch === '{' && parenDepth === 0) {
      braceDepth++;
      continue;
    }
    if (ch === '}' && braceDepth > 0 && parenDepth === 0) {
      braceDepth--;
      out += ' ';
      continue;
    }
    if (braceDepth > 0) continue;
    if (ch === '(') {
      parenDepth++;
      continue;
    }
    if (ch === ')' && parenDepth > 0) {
      parenDepth--;
      out += ' ';
      continue;
    }
    if (parenDepth > 0) continue;
    out += ch;
  }

  return out
    .replace(/\$\d+/g, ' ')
    .replace(/\b\d+\.+/g, ' ')
    .replace(/(?:1-0|0-1|1\/2-1\/2|\*)\s*$/g, ' ')
    .replace(/[!?]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Produce a deterministic canonical movetext string (ordered move sequence only).
 * Uses chess.js when valid so comments, variations, NAGs, [%clk], move numbers, and whitespace
 * differences never affect the hash.
 */
export function extractCanonicalMovetext(pgn: string): string {
  try {
    const chess = new Chess();
    chess.loadPgn(pgn);
    const moves = chess.history();
    if (moves.length > 0) {
      return moves.join(' ');
    }
  } catch {
    // Fall back to lexical stripping below
  }
  return stripMovetextFallback(pgn);
}

/**
 * Compute deterministic SHA-256 game fingerprint:
 *   normalizedWhite | normalizedBlack | normalizedDate | normalizedResult | canonicalMovetext
 * If Date is missing/unknown, appends TimeControl / StartTime if present to avoid short-game collisions.
 */
export function computeGameHash(input: {
  white: string;
  black: string;
  date?: string | null;
  result: string;
  pgn: string;
  canonicalMovetext?: string;
}): string {
  const normWhite = normalizePlayerName(input.white);
  const normBlack = normalizePlayerName(input.black);
  const rawDate =
    input.date ??
    extractPgnHeaderValue(input.pgn, 'UTCDate') ??
    extractPgnHeaderValue(input.pgn, 'Date');
  const normDate = normalizePgnDate(rawDate);
  const normResult = (input.result || extractPgnHeaderValue(input.pgn, 'Result') || '*').trim();
  const canonicalMovetext =
    input.canonicalMovetext !== undefined
      ? input.canonicalMovetext
      : extractCanonicalMovetext(input.pgn);

  const parts = [normWhite, normBlack, normDate, normResult, canonicalMovetext];
  if (!normDate) {
    const tc = extractPgnHeaderValue(input.pgn, 'TimeControl') ?? '';
    const startTime =
      extractPgnHeaderValue(input.pgn, 'UTCTime') ??
      extractPgnHeaderValue(input.pgn, 'StartTime') ??
      '';
    if (tc || startTime) {
      parts.push(`tc=${tc}`, `st=${startTime}`);
    }
  }

  return createHash('sha256').update(parts.join('|')).digest('hex');
}

/**
 * Split a single or multi-game PGN blob into individual trimmed game strings.
 * Handles headers appearing after comments/blank lines without splitting inside {...} or quotes.
 */
export function splitMultiGamePgn(rawText: string): string[] {
  const text = rawText.trim();
  if (!text) return [];

  const games: string[] = [];
  const lines = text.split(/\r?\n/);
  let current: string[] = [];
  let inBraceComment = false;
  let seenMovesInCurrent = false;

  for (const line of lines) {
    const trimmed = line.trim();
    const isHeaderLine = !inBraceComment && /^\[[A-Za-z0-9_]+\s+"(?:\\.|[^"\\])*"\]\s*$/.test(trimmed);

    if (isHeaderLine && seenMovesInCurrent) {
      const chunk = current.join('\n').trim();
      if (chunk) games.push(chunk);
      current = [line];
      seenMovesInCurrent = false;
    } else {
      current.push(line);
      if (!isHeaderLine && trimmed.length > 0 && !inBraceComment) {
        seenMovesInCurrent = true;
      }
    }

    // Track brace comments {...} across lines
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (ch === '{') inBraceComment = true;
      else if (ch === '}') inBraceComment = false;
    }
  }

  const tail = current.join('\n').trim();
  if (tail) games.push(tail);
  return games;
}
