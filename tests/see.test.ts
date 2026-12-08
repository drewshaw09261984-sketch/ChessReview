import { describe, expect, it } from 'vitest';
import { computeSacrificeMargin, staticExchangeEval } from '../shared/see';

describe('SEE (Static Exchange Evaluation)', () => {
  it('evaluates undefended and defended captures including X-ray batteries', () => {
    // White Rook on e1 captures Black Knight on e5 defended by Black pawn on d6: 3 - 5 = -2
    expect(staticExchangeEval('4k3/8/3p4/4n3/8/8/8/4R1K1 w - - 0 1', 'e1e5')).toBe(-2);

    // White Rook battery on e1+e2 captures Black Knight on e5 defended by pawn on d6 + Rook on e8:
    // Rxe5 dxe5 Rxe5 Rxe5 -> +3 - 5 + 1 - 5 = -6? Wait: Rxe5 (3) dxe5 (5) Rxe5 (1) Rxe5 (5) => White loses 2 vs standing pat:
    // Actually White stops after capturing d6? No: Black plays dxe5, White plays Rxe5 (+1) -> Black plays Rxe5 (+5):
    // Wait: White gets 3 - 5 = -2 if White stops; if White takes back dxe5 White gets 3 - 5 + 1 - 5 = -6 -> so White stops, net -2
    expect(staticExchangeEval('4r1k1/8/3p4/4n3/8/8/4R3/4R1K1 w - - 0 1', 'e2e5')).toBe(-2);

    // White Pawn on d4 takes Black Queen on e5 defended by d6 pawn: 9 - 1 = +8
    expect(staticExchangeEval('4k3/8/3p4/4q3/3P4/8/8/4K3 w - - 0 1', 'd4e5')).toBe(8);
  });

  it('respects king legality on defended target squares', () => {
    // White Queen on h7 defended by White Knight on g5: Black King cannot legally take Q on h7
    const fenAfterDefended = '6k1/7Q/8/6N1/8/8/8/6K1 b - - 0 1';
    const fenBeforeDefended = '6k1/7p/8/6N1/8/8/7Q/6K1 w - - 0 1';
    expect(computeSacrificeMargin(fenBeforeDefended, fenAfterDefended, 'h2h7')).toBe(-1); // took pawn(1), opp best legal capture = 0

    // White Queen on h7 NOT defended: Black King legally captures Q (SEE = 9), minus pawn(1) = 8
    const fenBeforeUndefended = '6k1/7p/8/8/8/8/7Q/6K1 w - - 0 1';
    const fenAfterUndefended = '6k1/7Q/8/8/8/8/8/6K1 b - - 0 1';
    expect(computeSacrificeMargin(fenBeforeUndefended, fenAfterUndefended, 'h2h7')).toBe(8);
  });

  it('detects true queen sacrifice margin >= 2', () => {
    // Greek gift / back-rank queen sac: White plays Qd8+ from equal position; Black Rook on f8 must capture Rxd8 (SEE = 9)
    const fenBefore = '5rk1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1';
    const fenAfter = '3Q1rk1/5ppp/8/8/8/8/5PPP/6K1 b - - 1 1';
    expect(computeSacrificeMargin(fenBefore, fenAfter, 'd1d8')).toBe(9);
  });
});
