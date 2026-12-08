import { describe, expect, it } from 'vitest';
import { parseUciLine, splitStdoutLines } from '../electron/engine/uciParser';
import {
  RECORDED_SF19_BLACK_TO_MOVE,
  RECORDED_SF19_CRITICAL_ERROR,
  RECORDED_SF19_HANDSHAKE_AND_STARTPOS,
  RECORDED_SF19_MATE_AND_EMPTY_PV
} from './fixtures/stockfish19-output';

describe('uciParser against recorded Stockfish 19 output', () => {
  it('parses Stockfish 19 handshake identity, EvalFile default, uciok, readyok, and 5 PV lines', () => {
    const events = RECORDED_SF19_HANDSHAKE_AND_STARTPOS.map((line) => parseUciLine(line, 'w'));

    expect(events.find((e) => e.type === 'id' && e.field === 'name')).toEqual({
      type: 'id',
      field: 'name',
      value: 'Stockfish 19'
    });

    const evalOption = events.find((e) => e.type === 'option' && e.name === 'EvalFile');
    expect(evalOption).toEqual({
      type: 'option',
      name: 'EvalFile',
      optionType: 'string',
      defaultValue: 'nn-1a298aa575a0.nnue'
    });

    expect(events.some((e) => e.type === 'option' && e.name === 'UCI_UseNNUE')).toBe(false);
    expect(events.some((e) => e.type === 'uciok')).toBe(true);
    expect(events.some((e) => e.type === 'readyok')).toBe(true);

    const pvLines = events.filter((e) => e.type === 'info_pv');
    expect(pvLines).toHaveLength(5);
    expect(pvLines[0]).toEqual({
      type: 'info_pv',
      multipv: 1,
      depth: 10,
      nodes: 40725,
      score: { cp: 25 },
      pv: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'd2d4', 'e5d4', 'f3d4', 'g8f6', 'd4c6', 'b7c6', 'b1c3']
    });
    expect(pvLines[4]?.multipv).toBe(5);
    expect(pvLines[4]?.score).toEqual({ cp: 6 });

    const bestmove = events.find((e) => e.type === 'bestmove');
    expect(bestmove).toEqual({ type: 'bestmove', move: 'e2e4', ponder: 'e7e5' });
  });

  it('negates cp and mate scores to White POV when Black is to move without creating -0', () => {
    const events = RECORDED_SF19_BLACK_TO_MOVE.map((line) => parseUciLine(line, 'b'));
    const pvLines = events.filter((e) => e.type === 'info_pv');
    expect(pvLines).toHaveLength(2);
    expect(pvLines[0]?.score).toEqual({ cp: -9 });
    expect(pvLines[1]?.score).toEqual({ cp: 0 });
    if (pvLines[1]?.type === 'info_pv' && 'cp' in pvLines[1].score) {
      expect(Object.is(pvLines[1].score.cp, -0)).toBe(false);
    }

    const blackMate = parseUciLine('info depth 4 multipv 1 score mate 2 nodes 120 pv e8d7', 'b');
    expect(blackMate).toEqual({
      type: 'info_pv',
      multipv: 1,
      depth: 4,
      nodes: 120,
      score: { mate: -2 },
      pv: ['e8d7']
    });
  });

  it('parses mate scores and empty pv lines from interrupted search', () => {
    const events = RECORDED_SF19_MATE_AND_EMPTY_PV.map((line) => parseUciLine(line, 'w'));
    expect(events[0]).toEqual({
      type: 'info_pv',
      multipv: 1,
      depth: 1,
      nodes: 0,
      score: { cp: 0 },
      pv: []
    });
    expect(events[1]).toEqual({
      type: 'info_pv',
      multipv: 1,
      depth: 8,
      nodes: 4729,
      score: { mate: 1 },
      pv: ['e1e8']
    });
    expect(events[2]).toEqual({ type: 'bestmove', move: 'e1e8', ponder: null });
  });

  it('ignores lowerbound and upperbound info lines', () => {
    expect(
      parseUciLine('info depth 14 seldepth 20 multipv 1 score cp 42 lowerbound nodes 50000 pv e2e4', 'w')
    ).toEqual({ type: 'info_bound' });
    expect(
      parseUciLine('info depth 14 seldepth 20 multipv 1 score cp 35 upperbound nodes 50000 pv d2d4', 'w')
    ).toEqual({ type: 'info_bound' });
    expect(parseUciLine('info depth 12 currmove e2e4 currmovenumber 1', 'w')).toEqual({ type: 'ignored' });
  });

  it('parses Stockfish 19 CRITICAL ERROR strings', () => {
    expect(parseUciLine(RECORDED_SF19_CRITICAL_ERROR, 'w')).toEqual({
      type: 'critical_error',
      message: RECORDED_SF19_CRITICAL_ERROR.slice('info string '.length)
    });
  });

  it('buffers stdout lines cleanly across arbitrary chunk splits', () => {
    const chunk1 = 'id name Stockfish';
    const chunk2 = ' 19\r\nuci';
    const chunk3 = 'ok\ninfo depth 1 multipv 1 score cp 10 nodes 5 pv e2e4\n';

    const s1 = splitStdoutLines('', chunk1);
    expect(s1.lines).toEqual([]);
    expect(s1.remainder).toBe('id name Stockfish');

    const s2 = splitStdoutLines(s1.remainder, chunk2);
    expect(s2.lines).toEqual(['id name Stockfish 19']);
    expect(s2.remainder).toBe('uci');

    const s3 = splitStdoutLines(s2.remainder, chunk3);
    expect(s3.lines).toEqual(['uciok', 'info depth 1 multipv 1 score cp 10 nodes 5 pv e2e4']);
    expect(s3.remainder).toBe('');
  });
});
