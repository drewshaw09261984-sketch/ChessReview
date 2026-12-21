import type { TimeControlCategory } from './types';

function extractHeader(pgn: string, name: string): string | null {
  const re = new RegExp(`^\\s*\\[${name}\\s+"([^"]*)"\\]\\s*$`, 'im');
  const match = re.exec(pgn);
  return match?.[1]?.trim() ?? null;
}

/**
 * Derive a standard time control category from PGN TimeControl / Event headers.
 * Uses estimated game duration = base + 40 * increment (Lichess/standard convention):
 *   bullet    < 180s
 *   blitz     < 600s
 *   rapid     < 1800s
 *   classical >= 1800s (including daily/correspondence)
 */
export function classifyTimeControl(pgn: string): TimeControlCategory {
  const tc = extractHeader(pgn, 'TimeControl');
  if (tc && tc !== '-' && tc !== '?') {
    if (tc.includes('/')) {
      // Correspondence / daily e.g. 1/86400 or multi-stage like 40/7200:3600
      const parts = tc.split('/');
      const numerator = Number.parseInt(parts[0] ?? '', 10);
      const denominator = Number.parseInt(parts[1] ?? '', 10);
      if (Number.isFinite(numerator) && Number.isFinite(denominator) && denominator > 0) {
        if (numerator === 1 && denominator >= 3600) {
          return 'classical';
        }
        return denominator >= 1800 ? 'classical' : 'rapid';
      }
    } else {
      const m = /^(\d+)(?:\+(\d+))?$/.exec(tc);
      if (m) {
        const base = Number.parseInt(m[1]!, 10);
        const inc = m[2] ? Number.parseInt(m[2], 10) : 0;
        const estimated = base + 40 * inc;
        if (estimated < 180) return 'bullet';
        if (estimated < 600) return 'blitz';
        if (estimated < 1800) return 'rapid';
        return 'classical';
      }
    }
  }

  const event = extractHeader(pgn, 'Event');
  if (event) {
    const lower = event.toLowerCase();
    if (lower.includes('bullet')) return 'bullet';
    if (lower.includes('blitz')) return 'blitz';
    if (lower.includes('rapid')) return 'rapid';
    if (lower.includes('classical') || lower.includes('daily') || lower.includes('correspondence')) {
      return 'classical';
    }
  }

  return 'unknown';
}
