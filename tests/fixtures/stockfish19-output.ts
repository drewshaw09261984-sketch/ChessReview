// Verbatim output recorded from Stockfish 19 (stockfish-windows-x86-64-universal.exe)
export const RECORDED_SF19_HANDSHAKE_AND_STARTPOS = [
  'Stockfish 19 by the Stockfish developers (see AUTHORS file)',
  'id name Stockfish 19',
  'id author the Stockfish developers (see AUTHORS file)',
  '',
  'option name Debug Log File type string default <empty>',
  'option name NumaPolicy type string default auto',
  'option name Threads type spin default 1 min 1 max 1024',
  'option name Hash type spin default 16 min 1 max 33554432',
  'option name Clear Hash type button',
  'option name Ponder type check default false',
  'option name MultiPV type spin default 1 min 1 max 256',
  'option name Skill Level type spin default 20 min 0 max 20',
  'option name Move Overhead type spin default 10 min 0 max 5000',
  'option name nodestime type spin default 0 min 0 max 10000',
  'option name UCI_Chess960 type check default false',
  'option name UCI_LimitStrength type check default false',
  'option name UCI_Elo type spin default 1320 min 1320 max 3190',
  'option name UCI_ShowWDL type check default false',
  'option name SyzygyPath type string default <empty>',
  'option name SyzygyProbeDepth type spin default 1 min 1 max 100',
  'option name Syzygy50MoveRule type check default true',
  'option name SyzygyProbeLimit type spin default 7 min 0 max 7',
  'option name EvalFile type string default nn-1a298aa575a0.nnue',
  'uciok',
  'readyok',
  'info string Available processors: 0-11',
  'info string Using 1 thread',
  'info string NNUE evaluation using nn-1a298aa575a0.nnue (109MiB, (86896, 1024, 32, 32, 1))',
  'info string Network replica 1: Shared memory.',
  'info depth 10 seldepth 14 multipv 1 score cp 25 nodes 40725 nps 2036250 hashfull 7 tbhits 0 time 20 pv e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4 g8f6 d4c6 b7c6 b1c3',
  'info depth 10 seldepth 18 multipv 2 score cp 21 nodes 40725 nps 2036250 hashfull 7 tbhits 0 time 20 pv d2d4 g8f6 c2c4 e7e6 g1f3 f8b4 b1c3 d7d5 c1d2 d5c4 e2e3 c7c5 f1c4 b4c3',
  'info depth 10 seldepth 17 multipv 3 score cp 21 nodes 40725 nps 2036250 hashfull 7 tbhits 0 time 20 pv g1f3 g8f6 c2c4 e7e6 b1c3 f8b4 d2d4 d7d5 c1d2 d5c4 e2e3',
  'info depth 10 seldepth 17 multipv 4 score cp 17 nodes 40725 nps 2036250 hashfull 7 tbhits 0 time 20 pv e2e3 g8f6 g1f3 d7d5 c2c4 e7e6 d2d4 f8e7 b1c3 e8g8',
  'info depth 10 seldepth 19 multipv 5 score cp 6 nodes 40725 nps 2036250 hashfull 7 tbhits 0 time 20 pv c2c4 e7e5 b1c3 g8f6 g1f3 b8c6 d2d4 e5d4 f3d4 f8c5 d4b3',
  'bestmove e2e4 ponder e7e5'
];

export const RECORDED_SF19_BLACK_TO_MOVE = [
  'info depth 16 seldepth 25 multipv 1 score cp 9 nodes 361710 nps 1773088 hashfull 109 tbhits 0 time 204 pv g8f6 b1c3 f8b4 c3d5 f6d5 e4d5 e5e4 d5c6 e4f3 d1f3 d7c6 f1c4 d8e7 f3e3 c8f5',
  'info depth 16 seldepth 26 multipv 2 score cp 0 nodes 361710 nps 1773088 hashfull 109 tbhits 0 time 204 pv f8c5 b1c3 d7d6 c3a4 g8e7 f1c4 e8g8 e1g1 e7g6 a4c5 d6c5 a2a4 d8f6 d2d3 h7h6 h2h3',
  'bestmove g8f6 ponder b1c3'
];

export const RECORDED_SF19_MATE_AND_EMPTY_PV = [
  'info depth 1 seldepth 0 multipv 1 score cp 0 nodes 0 nps 0 hashfull 0 tbhits 0 time 1 pv ',
  'info depth 8 seldepth 2 multipv 1 score mate 1 nodes 4729 nps 2364500 hashfull 0 tbhits 0 time 2 pv e1e8',
  'bestmove e1e8'
];

export const RECORDED_SF19_CRITICAL_ERROR =
  'info string CRITICAL ERROR: Command `position fen 8/8/8/8/8/8/8/8 w - - 0 1` failed. Reason: Unsupported position. Incorrect number of kings.';
