# AGENTS.md: Chess Review Pro

Offline-first desktop game review: Stockfish analysis, Top 5 lines, 10-label move grading, rule-based coach, local library. Network is used only for game import.

## Working rules
- Build one phase of `PHASES.md` at a time, then stop and report.
- Tick a box only after verifying it, and show the output. Every gate includes `npm run typecheck && npm test`.
- TypeScript `strict`, no `any`. Pin versions. Ask before adding a dependency.
- If this spec looks wrong or ambiguous, say so. Don't guess.

## Stack
Electron, React + TS + Vite, Tailwind + Lucide (sci-fi tactical HUD: `#060911` void, frosted dark-glass panels with `#00f0ff` cyan edge lighting; flat 2D board), `chess.js`, `react-chessboard`, `framer-motion`, `better-sqlite3`, `recharts`, Vitest, electron-builder, Stockfish 19 (child process, UCI).

## Layout
```text
shared/    types, IPC contract, pure logic: winProb, accuracy, classifier, elo, see, openings, coach, moveTree
electron/  main, preload, engine/{uciProcess,uciParser,live,reviewPool}, db/, import/
src/       React UI: components/{Board,Review,Modals,Layout}
engine/    Stockfish binary (gitignored)
```

## Core types
```ts
type Score = { cp: number } | { mate: number };   // ALWAYS White POV
interface Line { multipv: number; depth: number; nodes: number; score: Score; pv: string[] }
type TerminalOutcome = 'checkmate' | 'stalemate' | 'draw';
// When outcome is 'checkmate', score is { mate: 0 } and winner ('w' | 'b') resolves White Win% (100 vs 0).
interface MoveNode { id: string; parentId: string | null; uci: string; san: string; fen: string;
  classification?: MoveClass; children: MoveNode[] } // children[0] = main line
```

## Engine
- Binary: `process.resourcesPath/engine` when packaged, else `<app root>/engine`. Fallback: file dialog opened by main.
- Handshake: `uci`/`uciok`, set options, `isready`/`readyok`. NNUE is always on (no `UCI_UseNNUE` option). Footer shows `id name` and the `EvalFile` default.
- States: `idle → searching → stopping`. Send `stop` only while searching and wait for `bestmove` (an idle `stop` returns nothing).
- Send history (`position fen <start> moves …`), or repetitions are invisible.
- Buffer stdout by line. Ignore `lowerbound`/`upperbound`. Negate scores when Black is to move.
- Don't search finished positions (mate, stalemate, dead draw — mapped to `chess.isGameOver()`). Score them with `chess.js` (`{ mate: 0 }` with `outcome: 'checkmate'` and `winner: 'w' | 'b'`, or `{ cp: 0 }` with `outcome: 'stalemate' | 'draw'` and `winner: null`).
- Stockfish 19 **exits** on invalid input. Validate first: `chess.js` FEN check, side not to move isn't in check, castling rights match pieces, no newlines. On exit, restart and show the error; don't resend the input.
- Threads setting (default `max(1, cores-1)`) drives both roles:
  - Live: 1 process, MultiPV 5, `go infinite`, user Hash.
  - Review: that many 1-thread processes, Hash 64, MultiPV 2, `go nodes N`, `ucinewgame` + `isready` before each position (reproducible). Pause live meanwhile.

## IPC and security
- Typed contract in `shared/`. Each analysis has a `requestId`; drop stale results. Throttle updates to ~10/s.
- `contextIsolation`, `sandbox`, no `nodeIntegration`, strict CSP, block navigation. Validate every payload in main. Renderer never sends file paths.
- Imports run in main, one request at a time, with a descriptive User-Agent. On HTTP 429 wait 60 s.

## Math
- White Win% = `100 / (1 + e^(-0.00368208*cp))`, cp clamped ±1000; mate = 100 or 0; draw = 50. Eval bar uses this.
- Mover's view: `before` = Win% of best line; `after` = Win% of resulting position; `Δ = max(0, before-after)`. If the move is PV1, `after = before`.
- `alt` = Win% of the best line NOT starting with the played move.
- Move accuracy = `103.1668*e^(-0.04354*Δ) - 3.1669`, clamped 0–100.
- Game accuracy (Lichess method) = average of (a) volatility-weighted mean (weight = stdev of Win% in a window of `clamp(plies/10,2,8)`, clamped 0.5–12) and (b) harmonic mean (values ≥1).
- Game phase: endgame if ≤6 pieces excluding kings and pawns; else opening if ply ≤20; else middlegame.
- Elo estimate: interpolate accuracy→rating: 0:400, 50:800, 70:1350, 80:1700, 90:2150, 97:2600, 100:2900. Label it "estimate"; hide under 10 moves.

## Classification (first match wins)
| Label | Rule |
|---|---|
| book 📖 | ply ≤32, resulting position is in the opening index, Δ ≤5.5 |
| blunder ?? | allows a forced mate that didn't exist |
| miss × | had mate in ≤5 and lost it |
| brilliant !! | Δ ≤0.2; sacrifices ≥2 points (opponent's best SEE capture minus what this move took); after ≥50; alt <90; ≥2 legal moves |
| great ! | played PV1; before-alt ≥15; ≥2 legal moves; not a recapture |
| best ★ | PV1 or Δ ≤0.5 |
| miss × | opponent's last Δ >11; your Δ ≥10; after ≥ (your Win% before their error - 5) |
| excellent 👍 | Δ ≤2.5 |
| good ✓ | Δ ≤5.5 |
| inaccuracy ?! | Δ ≤11 |
| mistake ? | Δ ≤20 |
| blunder ?? | Δ >20 |

Opening index: `lichess-org/chess-openings` (CC0), keyed by EPD for every position on every line.

## Coach
State only what code verified on the board: allowed mate, hanging piece, missed mate, missed fork/material, sacrifice. Otherwise: "Best was <move>: <line>".

## Database
```text
games(id, source, source_id, pgn, white, black, result, eco, opening, played_at, UNIQUE(source, source_id))
reviews(id, game_id, engine, nodes, classifier_version, white_acc, black_acc)
positions(review_id, ply, fen, move_uci, best_score, best_pv, second_score, class, accuracy)  -- ply 0 = start
settings(key, value)
```
WAL, foreign keys on, migrate via `PRAGMA user_version`. Keep raw scores so rule changes re-grade without re-analysis.

## Licensing
Stockfish is GPL-3.0: ship its license and source link. Don't use `chessground` (GPL-3.0) unless this app will be GPL. Don't copy Chess.com art, sounds or avatars.
