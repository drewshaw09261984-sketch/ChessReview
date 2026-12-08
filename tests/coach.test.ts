import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { generateCoachFeedback, uciLineToSan } from '../shared/coach';

describe('coach: board-verified explanations and follow-up lines', () => {
  it('converts UCI PV lines to SAN cleanly', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const steps = uciLineToSan(start, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5']);
    expect(steps.map((s) => s.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
  });

  it('reports allowed mate when move allows forced mate that did not exist', () => {
    const fenBefore = '6k1/5ppp/8/8/8/8/4rPPP/1R4K1 w - - 0 30';
    const chess = new Chess(fenBefore);
    chess.move('Kf1');

    const fb = generateCoachFeedback({
      ply: 59,
      fenBefore,
      fenAfter: chess.fen(),
      moveUci: 'g1f1',
      moveSan: 'Kf1',
      classification: 'blunder',
      beforeScore: { cp: -900 },
      afterScore: { mate: -2 },
      bestPv: ['b1b8', 'e2e8', 'b8e8'],
      secondScore: { cp: -950 },
      afterBestPv: ['e2f2', 'f1g1', 'f2f1']
    });

    expect(fb.tag).toBe('allowed-mate');
    expect(fb.detail).toContain('allows forced mate');
    expect(fb.followUp?.movesUci.length).toBeGreaterThan(0);
  });

  it('reports missed mate when mover had mate in <= 5 and lost it', () => {
    const fenBefore = '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 40';
    const chess = new Chess(fenBefore);
    chess.move('Kf1');

    const fb = generateCoachFeedback({
      ply: 79,
      fenBefore,
      fenAfter: chess.fen(),
      moveUci: 'g1f1',
      moveSan: 'Kf1',
      classification: 'miss',
      beforeScore: { mate: 1 },
      afterScore: { cp: 150 },
      bestPv: ['e1e8'],
      secondScore: { cp: 150 }
    });

    expect(fb.tag).toBe('missed-mate');
    expect(fb.detail).toContain('Re8#');
    expect(fb.followUp?.movesSan).toEqual(['Re8#']);
  });

  it('reports hanging piece left en prise after move', () => {
    const fenBefore = '4k3/8/8/8/8/8/4Q3/4K3 w - - 0 25';
    const chess = new Chess(fenBefore);
    chess.move('Qe7+'); // wait: e7 is defended? No, Ke8 takes Qxe7!
    const fb = generateCoachFeedback({
      ply: 49,
      fenBefore,
      fenAfter: chess.fen(),
      moveUci: 'e2e7',
      moveSan: 'Qe7+',
      classification: 'blunder',
      beforeScore: { cp: 900 },
      afterScore: { cp: 0 },
      bestPv: ['e2a6'],
      secondScore: { cp: 800 }
    });

    expect(fb.tag).toBe('hanging-piece');
    expect(fb.detail).toContain('queen on e7 hanging');
    expect(fb.detail).toContain('Best was Qa6');
  });

  it('reports missed fork when best move forks two valuable pieces', () => {
    // White knight on f3 can play Nd4 or Ne5? Let's use Nc7+ forking King on e8 and Rook on a8!
    const fenBefore = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 25';
    const chess = new Chess(fenBefore);
    chess.move('Kd2');

    const fb = generateCoachFeedback({
      ply: 49,
      fenBefore,
      fenAfter: chess.fen(),
      moveUci: 'e1d2',
      moveSan: 'Kd2',
      classification: 'mistake',
      beforeScore: { cp: 450 },
      afterScore: { cp: 50 },
      bestPv: ['b5c7', 'e8d7', 'c7a8'],
      secondScore: { cp: 50 }
    });

    expect(fb.tag).toBe('missed-fork');
    expect(fb.detail).toContain('Nc7+');
    expect(fb.detail).toContain('forking');
  });

  it('reports sacrifice on brilliant moves and falls back to "Best was <move>: <line>" otherwise', () => {
    const fenBefore = '5rk1/1q3ppp/8/8/8/7P/4QPP1/4R1K1 w - - 0 25';
    const c1 = new Chess(fenBefore);
    c1.move('Qe8');
    const sacFb = generateCoachFeedback({
      ply: 49,
      fenBefore,
      fenAfter: c1.fen(),
      moveUci: 'e2e8',
      moveSan: 'Qe8',
      classification: 'brilliant',
      beforeScore: { mate: 2 },
      afterScore: { mate: 1 },
      bestPv: ['e2e8', 'f8e8', 'e1e8'],
      secondScore: { cp: 0 },
      afterBestPv: ['f8e8', 'e1e8']
    });
    expect(sacFb.tag).toBe('sacrifice');
    expect(sacFb.followUp?.movesSan).toEqual(['Rxe8', 'Rxe8#']);

    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const c2 = new Chess(start);
    c2.move('a3');
    const fallbackFb = generateCoachFeedback({
      ply: 1,
      fenBefore: start,
      fenAfter: c2.fen(),
      moveUci: 'a2a3',
      moveSan: 'a3',
      classification: 'inaccuracy',
      beforeScore: { cp: 30 },
      afterScore: { cp: -10 },
      bestPv: ['e2e4', 'e7e5', 'g1f3'],
      secondScore: { cp: 25 }
    });
    expect(fallbackFb.tag).toBe('best-line');
    expect(fallbackFb.detail).toBe('Best was e4: e4 e5 Nf3.');
  });
});
