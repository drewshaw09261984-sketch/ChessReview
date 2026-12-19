import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { classifyMove, gradeGamePositions } from '../shared/classifier';
import type { PositionAnalysisRecord } from '../shared/types';
import { cpToExpectedPoints, scoreToWhiteWinProb } from '../shared/winProb';

describe('move classifier & Phase 3 gate rules', () => {
  it('grades allowing mate in a lost position as blunder', () => {
    // White is already losing (-9.00 cp, ~3.5% Win%), plays a move that allows forced mate in 2 (didn't exist before).
    // Even though delta (~3.5) is <= 5.5, allowing a new forced mate must be blunder.
    const fenBefore = '6k1/5ppp/8/8/8/8/4rPPP/1R4K1 w - - 0 30';
    const chess = new Chess(fenBefore);
    chess.move('Kf1'); // allows Rxf2+ / Re1# style mate
    const fenAfter = chess.fen();

    const res = classifyMove({
      ply: 59,
      moverColor: 'w',
      fenBefore,
      fenAfter,
      moveUci: 'g1f1',
      prevMoveUci: null,
      prevMoveWasCapture: false,
      beforeScore: { cp: -900 },
      afterScore: { mate: -2 },
      bestMoveUci: 'b1b8',
      secondScore: { cp: -950 },
      oppLastDelta: 0,
      yourWinProbBeforeOppError: 3.5
    });

    expect(res.delta).toBeLessThan(5.5);
    expect(res.classification).toBe('blunder');
  });

  it('grades a mating queen sacrifice from an equal position as brilliant', () => {
    // Equal material (Q+R vs Q+R): White plays Qe8!! sacrificing Queen (0 taken, Rxe8 SEE = +4) leading to Rxe8#,
    // while PV2 leaves the position equal (0.00 -> alt = 50 < 90).
    const fenBefore = '5rk1/1q3ppp/8/8/8/7P/4QPP1/4R1K1 w - - 0 25';
    const chess = new Chess(fenBefore);
    chess.move({ from: 'e2', to: 'e8' });
    const fenAfter = chess.fen();

    const res = classifyMove({
      ply: 49,
      moverColor: 'w',
      fenBefore,
      fenAfter,
      moveUci: 'e2e8',
      prevMoveUci: null,
      prevMoveWasCapture: false,
      beforeScore: { mate: 2 },
      afterScore: { mate: 1 },
      bestMoveUci: 'e2e8',
      secondScore: { cp: 0 },
      oppLastDelta: 0,
      yourWinProbBeforeOppError: 50
    });

    expect(res.classification).toBe('brilliant');
  });

  it('grades an unpunished blunder as miss', () => {
    // Opponent's previous move dropped > 11 Win% (from 50% to 15%), leaving White with 85% Win%.
    // White misses the punishment and plays a move dropping to 60% (delta = 25 >= 10, after = 60 >= 50 - 5).
    const fenBefore = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    const chess = new Chess(fenBefore);
    chess.move('a3');
    const fenAfter = chess.fen();

    const res = classifyMove({
      ply: 35,
      moverColor: 'w',
      fenBefore,
      fenAfter,
      moveUci: 'a2a3',
      prevMoveUci: 'e7e5',
      prevMoveWasCapture: false,
      beforeScore: { cp: 471 }, // ~85% Win%
      afterScore: { cp: 110 }, // ~60% Win%
      bestMoveUci: 'f3e5',
      secondScore: { cp: 150 },
      oppLastDelta: 35,
      yourWinProbBeforeOppError: 50
    });

    expect(res.delta).toBeGreaterThanOrEqual(10);
    expect(res.classification).toBe('miss');
  });

  it('grades 2.g4 in 1.f3 e5 2.g4 as NOT book (blunder)', () => {
    const chess = new Chess();
    const f0 = chess.fen();
    chess.move('f3');
    const f1 = chess.fen();
    chess.move('e5');
    const f2 = chess.fen();
    chess.move('g4');
    const f3 = chess.fen();

    const positions: PositionAnalysisRecord[] = [
      { ply: 0, fen: f0, moveUci: null, bestScore: { cp: 25 }, bestPv: ['e2e4'], secondScore: { cp: 20 } },
      { ply: 1, fen: f1, moveUci: 'f2f3', bestScore: { cp: -60 }, bestPv: ['e7e5'], secondScore: { cp: -50 } },
      { ply: 2, fen: f2, moveUci: 'e7e5', bestScore: { cp: -75 }, bestPv: ['e2e4'], secondScore: { cp: -80 } },
      { ply: 3, fen: f3, moveUci: 'g2g4', bestScore: { mate: -1 }, bestPv: ['d8h4'], secondScore: { cp: -400 } }
    ];

    const { gradedPositions } = gradeGamePositions(positions);
    const g4 = gradedPositions[3]!;
    expect(g4.classification).not.toBe('book');
    expect(g4.classification).toBe('blunder');
  });

  it('handles missed mate in <=5, great non-recapture vs recapture, book, and delta tiers', () => {
    // 1. Had mate in 4 and lost it -> miss
    const fenMate = '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 40';
    const c1 = new Chess(fenMate);
    c1.move('Kf1');
    const missedMate = classifyMove({
      ply: 79,
      moverColor: 'w',
      fenBefore: fenMate,
      fenAfter: c1.fen(),
      moveUci: 'g1f1',
      prevMoveUci: null,
      prevMoveWasCapture: false,
      beforeScore: { mate: 4 },
      afterScore: { cp: 250 },
      bestMoveUci: 'e1e8',
      secondScore: { cp: 250 },
      oppLastDelta: 0,
      yourWinProbBeforeOppError: 50
    });
    expect(missedMate.classification).toBe('miss');

    // 2. Great move (PV1, before - alt >= 15, >= 2 legal moves, not a recapture)
    const fenGreat = '4k3/8/8/4n3/8/8/4Q3/4K3 w - - 0 40';
    const c2 = new Chess(fenGreat);
    c2.move('Qb5');
    const greatRes = classifyMove({
      ply: 79,
      moverColor: 'w',
      fenBefore: fenGreat,
      fenAfter: c2.fen(),
      moveUci: 'e2b5',
      prevMoveUci: 'd7e5',
      prevMoveWasCapture: false,
      beforeScore: { cp: 500 },
      afterScore: { cp: 500 },
      bestMoveUci: 'e2b5',
      secondScore: { cp: 0 },
      oppLastDelta: 0,
      yourWinProbBeforeOppError: 50
    });
    expect(greatRes.classification).toBe('great');

    // 3. Same move if it WAS a recapture onto e5 after opponent captured on e5 -> falls through to `best`
    const c3 = new Chess(fenGreat);
    c3.move('Qxe5');
    const recaptureRes = classifyMove({
      ply: 79,
      moverColor: 'w',
      fenBefore: fenGreat,
      fenAfter: c3.fen(),
      moveUci: 'e2e5',
      prevMoveUci: 'd7e5',
      prevMoveWasCapture: true,
      beforeScore: { cp: 500 },
      afterScore: { cp: 500 },
      bestMoveUci: 'e2e5',
      secondScore: { cp: 0 },
      oppLastDelta: 0,
      yourWinProbBeforeOppError: 50
    });
    expect(recaptureRes.classification).toBe('best');

    // 4. Book move (1. e4 within ply 32 and delta <= 5.5)
    const start = new Chess();
    const s0 = start.fen();
    start.move('e4');
    const bookRes = classifyMove({
      ply: 1,
      moverColor: 'w',
      fenBefore: s0,
      fenAfter: start.fen(),
      moveUci: 'e2e4',
      prevMoveUci: null,
      prevMoveWasCapture: false,
      beforeScore: { cp: 25 },
      afterScore: { cp: 22 },
      bestMoveUci: 'e2e4',
      secondScore: { cp: 20 },
      oppLastDelta: null,
      yourWinProbBeforeOppError: null
    });
    expect(bookRes.classification).toBe('book');
    expect(scoreToWhiteWinProb({ cp: 0 })).toBe(50);
  });

  it('uses rating-adjusted EP and gives the same cp drop a higher label for stronger players', () => {
    const ep800Before = cpToExpectedPoints(100, 800);
    const ep800After = cpToExpectedPoints(0, 800);
    const ep2000Before = cpToExpectedPoints(100, 2000);
    const ep2000After = cpToExpectedPoints(0, 2000);

    expect(ep2000Before - ep2000After).toBeGreaterThan(ep800Before - ep800After);

    const base = {
      ply: 1,
      moverColor: 'w' as const,
      fenBefore: '7k/8/8/8/8/8/8/6K1 w - - 0 1',
      fenAfter: '7k/8/8/8/8/8/8/6K1 w - - 0 1',
      moveUci: 'g1g2',
      prevMoveUci: null,
      prevMoveWasCapture: false,
      beforeScore: { cp: 100 } as const,
      afterScore: { cp: 0 } as const,
      bestMoveUci: 'g1g1',
      secondScore: { cp: 0 } as const,
      oppLastDelta: null,
      yourWinProbBeforeOppError: null
    };

    expect(classifyMove({ ...base, playerRating: 800 }).classification).not.toBe('blunder');
    expect(classifyMove({ ...base, playerRating: 2000 }).epLoss).toBeGreaterThan(
      classifyMove({ ...base, playerRating: 800 }).epLoss
    );
  });

  it('does not blunder a winning position that remains a strong mate or plus-centipawn position', () => {
    const fen = '7k/8/8/8/8/8/5R2/6K1 w - - 0 1';
    const result = classifyMove({
      ply: 1,
      moverColor: 'w',
      fenBefore: fen,
      fenAfter: fen,
      moveUci: 'f2f8',
      prevMoveUci: null,
      prevMoveWasCapture: false,
      beforeScore: { mate: 2 },
      afterScore: { cp: 700 },
      bestMoveUci: 'f2f8',
      secondScore: { cp: 650 },
      oppLastDelta: null,
      yourWinProbBeforeOppError: null
    });

    expect(result.classification).not.toBe('blunder');
  });

  it('does not classify an already-winning sacrifice as brilliant', () => {
    const fenBefore = '5rk1/1q3ppp/8/8/8/7P/4QPP1/4R1K1 w - - 0 25';
    const chess = new Chess(fenBefore);
    chess.move({ from: 'e2', to: 'e8' });

    const result = classifyMove({
      ply: 49,
      moverColor: 'w',
      fenBefore,
      fenAfter: chess.fen(),
      moveUci: 'e2e8',
      prevMoveUci: null,
      prevMoveWasCapture: false,
      beforeScore: { mate: 1 },
      afterScore: { cp: 0 },
      bestMoveUci: 'e2e8',
      secondScore: { cp: 0 },
      oppLastDelta: null,
      yourWinProbBeforeOppError: null
    });

    expect(result.classification).not.toBe('brilliant');
  });

  it('fails Tricky on a PV1 move, a simple recapture, and a retreat', () => {
    const fen = '7k/8/8/8/8/8/5R2/6K1 w - - 0 1';
    const chess = new Chess(fen);
    chess.move({ from: 'f2', to: 'f8' });

    const pv1 = classifyMove({
      ply: 1,
      moverColor: 'w',
      fenBefore: fen,
      fenAfter: chess.fen(),
      moveUci: 'f2f8',
      prevMoveUci: null,
      prevMoveWasCapture: false,
      beforeScore: { cp: 200 },
      afterScore: { cp: 100 },
      bestMoveUci: 'f2f8',
      secondScore: { cp: 180 },
      oppLastDelta: null,
      yourWinProbBeforeOppError: null
    });
    expect(pv1.classification).not.toBe('tricky');

    const recapture = classifyMove({
      ply: 1,
      moverColor: 'w',
      fenBefore: '5r1k/8/8/8/8/8/5R2/6K1 w - - 0 1',
      fenAfter: '5R1k/8/8/8/8/8/8/6K1 b - - 0 1',
      moveUci: 'f2f8',
      prevMoveUci: 'g8f8',
      prevMoveWasCapture: true,
      beforeScore: { cp: 200 },
      afterScore: { cp: 100 },
      bestMoveUci: 'f2a2',
      secondScore: { cp: 180 },
      oppLastDelta: null,
      yourWinProbBeforeOppError: null
    });
    expect(recapture.classification).not.toBe('tricky');

    const retreat = classifyMove({
      ply: 1,
      moverColor: 'w',
      fenBefore: '6k1/8/8/8/8/8/5R2/6K1 w - - 0 1',
      fenAfter: '6k1/8/8/8/8/8/8/5RK1 b - - 0 1',
      moveUci: 'f2f1',
      prevMoveUci: null,
      prevMoveWasCapture: false,
      beforeScore: { cp: 200 },
      afterScore: { cp: 100 },
      bestMoveUci: 'f2a2',
      secondScore: { cp: 180 },
      oppLastDelta: null,
      yourWinProbBeforeOppError: null
    });
    expect(retreat.classification).not.toBe('tricky');
  });

  it('keeps exact zero-loss moves Best and near-best moves Excellent', () => {
    const fenBefore = '7k/8/8/8/8/8/8/6K1 w - - 0 1';
    const chess = new Chess(fenBefore);
    chess.move('Kf1');
    const base = {
      ply: 1,
      moverColor: 'w' as const,
      fenBefore,
      fenAfter: chess.fen(),
      moveUci: 'g1f1',
      prevMoveUci: null,
      prevMoveWasCapture: false,
      beforeScore: { cp: 100 } as const,
      bestMoveUci: 'g1h1',
      secondScore: { cp: 90 } as const,
      oppLastDelta: null,
      yourWinProbBeforeOppError: null
    };

    expect(classifyMove({ ...base, afterScore: { cp: 100 } }).classification).toBe('best');
    expect(classifyMove({ ...base, afterScore: { cp: 99 } }).classification).toBe('excellent');
  });

  it('grades a non-PV1 fork as tricky but not a checking move alone', () => {
    const forkFen = '4k3/3q4/8/8/4N3/8/8/K7 w - - 0 1';
    const forkChess = new Chess(forkFen);
    forkChess.move('Nf6+');
    const fork = classifyMove({
      ply: 1,
      moverColor: 'w',
      fenBefore: forkFen,
      fenAfter: forkChess.fen(),
      moveUci: 'e4f6',
      prevMoveUci: null,
      prevMoveWasCapture: false,
      beforeScore: { cp: 200 },
      afterScore: { cp: 150 },
      bestMoveUci: 'a1b1',
      secondScore: { cp: 180 },
      oppLastDelta: null,
      yourWinProbBeforeOppError: null
    });
    expect(fork.classification).toBe('tricky');

    const fenBefore = '7k/8/8/8/8/8/5R2/6K1 w - - 0 1';
    const chess = new Chess(fenBefore);
    chess.move({ from: 'f2', to: 'f8' });

    const result = classifyMove({
      ply: 1,
      moverColor: 'w',
      fenBefore,
      fenAfter: chess.fen(),
      moveUci: 'f2f8',
      prevMoveUci: null,
      prevMoveWasCapture: false,
      beforeScore: { cp: 200 },
      afterScore: { cp: 100 },
      bestMoveUci: 'f2a2',
      secondScore: { cp: 180 },
      oppLastDelta: null,
      yourWinProbBeforeOppError: null
    });

    expect(result.delta).toBeGreaterThanOrEqual(2.5);
    expect(result.delta).toBeLessThanOrEqual(11);
    expect(result.classification).not.toBe('tricky');
  });

  it('requires a 10-point swing and a retained pre-error chance for an unpunished miss', () => {
    const fenBefore = '7k/8/8/8/8/8/8/6K1 w - - 0 1';
    const chess = new Chess(fenBefore);
    chess.move('Kf1');
    const base = {
      ply: 1,
      moverColor: 'w' as const,
      fenBefore,
      fenAfter: chess.fen(),
      moveUci: 'g1f1',
      prevMoveUci: null,
      prevMoveWasCapture: false,
      bestMoveUci: 'g1h1',
      secondScore: { cp: 600 } as const,
      oppLastDelta: 12,
      yourWinProbBeforeOppError: 80
    };

    expect(
      classifyMove({
        ...base,
        beforeScore: { cp: 700 },
        afterScore: { cp: 350 }
      }).classification
    ).toBe('miss');
    expect(
      classifyMove({
        ...base,
        beforeScore: { cp: 600 },
        afterScore: { cp: 500 }
      }).classification
    ).not.toBe('miss');
  });
});
