import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LiveEngineController } from '../electron/engine/live';
import { parsePgnForReview, ReviewCancelledError, ReviewPool } from '../electron/engine/reviewPool';
import { gradeGamePositions } from '../shared/classifier';

const REAL_STOCKFISH_PATH = path.resolve(
  process.cwd(),
  'engine',
  'stockfish-windows-x86-64-universal.exe'
);

const SHORT_PGN = `[Event "Determinism Check"]
[White "Alpha"]
[Black "Beta"]
[Result "0-1"]

1. f3 e5 2. g4 Qh4# 0-1`;

const MEDIUM_PGN = `[Event "Cancel & Determinism Test"]
[White "WhitePlayer"]
[Black "BlackPlayer"]
[Result "*"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 *`;

describe('ReviewPool with real Stockfish 19', () => {
  it('produces identical raw scores and identical grades when reviewing the same PGN twice', async () => {
    const parsed = parsePgnForReview(SHORT_PGN);
    expect(parsed.tasks).toHaveLength(5);
    expect(parsed.tasks[4]?.terminal).toEqual({ outcome: 'checkmate', winner: 'b' });

    const pool = new ReviewPool();
    const progressEvents: number[] = [];

    const run1 = await pool.runReview({
      binaryPath: REAL_STOCKFISH_PATH,
      tasks: parsed.tasks,
      allMovesUci: parsed.allMovesUci,
      nodes: 50_000,
      threads: 2,
      onProgress: (p) => progressEvents.push(p.percent)
    });

    const run2 = await pool.runReview({
      binaryPath: REAL_STOCKFISH_PATH,
      tasks: parsed.tasks,
      allMovesUci: parsed.allMovesUci,
      nodes: 50_000,
      threads: 2
    });

    expect(progressEvents.at(-1)).toBe(100);
    expect(run1).toEqual(run2);

    const g1 = gradeGamePositions(run1);
    const g2 = gradeGamePositions(run2);
    expect(g1).toEqual(g2);
    expect(g1.gradedPositions[3]?.classification).toBe('blunder'); // 2.g4 is not book!
    expect(g1.gradedPositions[4]?.classification).not.toBeNull();
  }, 20000);

  it('supports pause/resume of live analysis and mid-review cancellation', async () => {
    const liveSnapshots: number[] = [];
    const live = new LiveEngineController(
      {
        onAnalysisUpdate: (snap) => {
          if (snap.lines.length > 0) liveSnapshots.push(snap.requestId);
        },
        onDiagnosticsUpdate: () => {}
      },
      { threads: 1, hashMb: 32 }
    );

    live.startBinary(REAL_STOCKFISH_PATH, 'bundled');
    await new Promise<void>((resolve, reject) => {
      const deadline = Date.now() + 5000;
      const check = () => {
        if (live.getStatus() === 'idle') return resolve();
        if (Date.now() > deadline) return reject(new Error('Live handshake timeout'));
        setTimeout(check, 20);
      };
      check();
    });

    live.analyze({
      requestId: 1,
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      moves: []
    });
    await new Promise((r) => setTimeout(r, 150));

    live.pause();
    const parsed = parsePgnForReview(MEDIUM_PGN);
    const pool = new ReviewPool();

    const reviewPromise = pool.runReview({
      binaryPath: REAL_STOCKFISH_PATH,
      tasks: parsed.tasks,
      allMovesUci: parsed.allMovesUci,
      nodes: 1_000_000,
      threads: 2,
      onProgress: (p) => {
        if (p.completed >= 1) {
          pool.cancel();
        }
      }
    });

    await expect(reviewPromise).rejects.toBeInstanceOf(ReviewCancelledError);
    expect(pool.isActive()).toBe(false);

    live.resume();
    await new Promise((r) => setTimeout(r, 180));
    expect(liveSnapshots.includes(1)).toBe(true);
    live.dispose();
  }, 20000);

  it('parsePgnForReview records allMovesUci once and handles stalemate, promotion, and custom FEN', () => {
    // Stalemate from custom FEN
    const stalematePgn = `[FEN "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1"]\n[Result "1/2-1/2"]\n\n*`;
    const stalemateParsed = parsePgnForReview(stalematePgn);
    expect(stalemateParsed.allMovesUci).toEqual([]);
    expect(stalemateParsed.tasks).toHaveLength(1);
    expect(stalemateParsed.tasks[0]?.terminal).toEqual({ outcome: 'stalemate', winner: null });
    expect(stalemateParsed.tasks[0]?.terminalScore).toEqual({ cp: 0 });

    // Promotion + checkmate from custom FEN
    const promoPgn = `[FEN "6k1/P7/6K1/8/8/8/8/8 w - - 0 1"]\n[Result "1-0"]\n\n1. a8=Q# 1-0`;
    const promoParsed = parsePgnForReview(promoPgn);
    expect(promoParsed.allMovesUci).toEqual(['a7a8q']);
    expect(promoParsed.tasks).toHaveLength(2);
    expect(promoParsed.tasks[1]?.moveUci).toBe('a7a8q');
    expect(promoParsed.tasks[1]?.movesSoFar).toBeUndefined();
    expect(promoParsed.tasks[1]?.terminal).toEqual({ outcome: 'checkmate', winner: 'w' });
    expect(promoParsed.tasks[1]?.terminalScore).toEqual({ mate: 0 });

    // Normal game omits per-task movesSoFar clones
    const normalParsed = parsePgnForReview(MEDIUM_PGN);
    expect(normalParsed.allMovesUci).toHaveLength(10);
    expect(normalParsed.tasks).toHaveLength(11);
    for (const task of normalParsed.tasks) {
      expect(task.movesSoFar).toBeUndefined();
    }
  });

  it('reuses warm workers deterministically across runs and disposes cleanly', async () => {
    const parsed = parsePgnForReview(SHORT_PGN);
    const completedPlies: number[] = [];
    const pool = new ReviewPool({ keepWarmMs: 5_000 });
    try {
      const first = await pool.runReview({
        binaryPath: REAL_STOCKFISH_PATH,
        tasks: parsed.tasks,
        allMovesUci: parsed.allMovesUci,
        nodes: 50_000,
        threads: 2,
        onPositionComplete: (pos) => completedPlies.push(pos.ply)
      });
      const second = await pool.runReview({
        binaryPath: REAL_STOCKFISH_PATH,
        tasks: parsed.tasks,
        allMovesUci: parsed.allMovesUci,
        nodes: 50_000,
        threads: 2
      });
      expect(completedPlies.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4]);
      expect(first).toEqual(second);
    } finally {
      pool.dispose();
    }
    expect(pool.isActive()).toBe(false);
  }, 20000);
});
