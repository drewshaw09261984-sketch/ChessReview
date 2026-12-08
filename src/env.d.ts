import type { ChessReviewApi } from '../shared/ipc';

declare global {
  interface Window {
    chessReview: ChessReviewApi;
  }
}

export {};
