export interface EloRatings {
  white: number | null;
  black: number | null;
}

export interface EloEstimateContext {
  playerElo?: number | null;
  opponentElo?: number | null;
  totalGameMoves?: number;
  opponentAccuracy?: number | null;
}

const MIN_ELO = 100;
const MAX_RATED_ELO = 3500;
const MAX_UNRATED_ELO = 3000;
const RATING_ANCHOR = 1500;

function parsePgnRating(pgn: string, header: 'WhiteElo' | 'BlackElo'): number | null {
  const value = new RegExp(`^\\s*\\[${header}\\s+"([^"]+)"\\]\\s*$`, 'im').exec(pgn)?.[1];
  if (!value || !/^\d+$/.test(value)) return null;

  const rating = Number(value);
  return Number.isSafeInteger(rating) && rating >= MIN_ELO && rating <= MAX_RATED_ELO
    ? rating
    : null;
}

export function extractPgnEloRatings(pgn: string): EloRatings {
  return {
    white: parsePgnRating(pgn, 'WhiteElo'),
    black: parsePgnRating(pgn, 'BlackElo')
  };
}

function isValidElo(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value) && value >= MIN_ELO && value <= MAX_RATED_ELO;
}

/**
 * Estimates playing strength from accuracy, anchored to actual ratings when both are available.
 */
export function estimateElo(
  accuracy: number,
  moveCount: number,
  context: EloEstimateContext = {}
): number | null {
  if (moveCount < 10) return null;

  const clampedAccuracy = Math.max(0, Math.min(100, accuracy));
  const rawRated = Math.max(MIN_ELO, Math.min(MAX_RATED_ELO, (clampedAccuracy - 64) * 100));

  if (isValidElo(context.playerElo) && isValidElo(context.opponentElo)) {
    const blended =
      0.65 * context.playerElo + 0.25 * rawRated + 0.1 * context.opponentElo;
    const isExtremeAccuracy = clampedAccuracy <= 40 || clampedAccuracy >= 95;
    const anchored = isExtremeAccuracy
      ? blended
      : Math.max(context.playerElo - 400, Math.min(context.playerElo + 400, blended));
    return Math.round(Math.max(MIN_ELO, Math.min(MAX_RATED_ELO, anchored)));
  }

  let estimate = Math.max(
    MIN_ELO,
    Math.min(MAX_UNRATED_ELO, (clampedAccuracy - 64) * 100)
  );
  if (estimate > RATING_ANCHOR && context.totalGameMoves !== undefined && context.totalGameMoves < 20) {
    estimate = RATING_ANCHOR + (estimate - RATING_ANCHOR) * 0.85;
  }
  if (
    estimate > RATING_ANCHOR &&
    context.opponentAccuracy !== null &&
    context.opponentAccuracy !== undefined &&
    Math.abs(clampedAccuracy - context.opponentAccuracy) >= 25
  ) {
    estimate = RATING_ANCHOR + (estimate - RATING_ANCHOR) * 0.85;
  }
  return Math.round(Math.max(MIN_ELO, Math.min(MAX_UNRATED_ELO, estimate)));
}
