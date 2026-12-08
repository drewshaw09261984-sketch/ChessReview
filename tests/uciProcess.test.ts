import { EventEmitter } from 'node:events';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LiveEngineController } from '../electron/engine/live';
import { UciProcess, type SpawnedEngineProcess } from '../electron/engine/uciProcess';
import type { AnalysisSnapshot, Line } from '../shared/types';

class MockEngineChild extends EventEmitter implements SpawnedEngineProcess {
  readonly written: string[] = [];
  readonly stdout = new EventEmitter();
  readonly stderr = new EventEmitter();
  killed = false;

  readonly stdin = {
    write: (data: string) => {
      this.written.push(data);
    }
  };

  override on(event: 'close', listener: (code: number | null, signal: NodeJS.Signals | null) => void): this;
  override on(event: 'error', listener: (err: Error) => void): this;
  override on(event: string, listener: (...args: never[]) => void): this {
    return super.on(event, listener as (...args: unknown[]) => void);
  }

  emitStdout(text: string): void {
    this.stdout.emit('data', Buffer.from(text, 'utf8'));
  }

  kill(): boolean {
    this.killed = true;
    return true;
  }
}

const REAL_STOCKFISH_PATH = path.resolve(
  process.cwd(),
  'engine',
  'stockfish-windows-x86-64-universal.exe'
);

describe('UciProcess state machine (mocked)', () => {
  it('completes UCI handshake without UCI_UseNNUE and ignores idle stop()', () => {
    let child: MockEngineChild | null = null;
    const statuses: string[] = [];

    const uci = new UciProcess(
      { threads: 2, hashMb: 64, multiPv: 5 },
      { onStatus: (s) => statuses.push(s) },
      () => {
        child = new MockEngineChild();
        return child;
      }
    );

    uci.start('fake-sf.exe', 'bundled');
    expect(child).not.toBeNull();
    expect(child!.written).toEqual(['uci\n']);

    child!.emitStdout(
      'id name Stockfish 19\noption name EvalFile type string default nn-1a298aa575a0.nnue\nuciok\n'
    );
    expect(child!.written).toEqual([
      'uci\n',
      'setoption name Threads value 2\n',
      'setoption name Hash value 64\n',
      'setoption name MultiPV value 5\n',
      'isready\n'
    ]);
    expect(child!.written.some((w) => w.includes('UCI_UseNNUE'))).toBe(false);

    child!.emitStdout('readyok\n');
    expect(uci.getStatus()).toBe('idle');
    expect(uci.getIdentity().idName).toBe('Stockfish 19');
    expect(uci.getIdentity().evalFile).toBe('nn-1a298aa575a0.nnue');

    // Idle stop() must not write `stop` to engine stdin
    uci.stop();
    expect(child!.written.filter((w) => w === 'stop\n')).toHaveLength(0);

    uci.dispose();
  });

  it('queues latest search on rapid transitions, sends stop once, and drops obsolete lines', () => {
    let child: MockEngineChild | null = null;
    const received: Array<{ requestId: number; line: Line }> = [];

    const uci = new UciProcess(
      { threads: 1, hashMb: 32, multiPv: 5 },
      {
        onInfoLine: (requestId, line) => received.push({ requestId, line })
      },
      () => {
        child = new MockEngineChild();
        return child;
      }
    );

    uci.start('fake-sf.exe', 'bundled');
    child!.emitStdout('uciok\n');
    child!.emitStdout('readyok\n');

    uci.search({ requestId: 1, fen: 'fen1', moves: [], sideToMove: 'w' });
    expect(uci.getStatus()).toBe('searching');

    // Rapidly replace 2..50 while searching/stopping
    for (let id = 2; id <= 50; id++) {
      uci.search({ requestId: id, fen: `fen${id}`, moves: ['e2e4'], sideToMove: 'b' });
    }
    expect(uci.getStatus()).toBe('stopping');
    expect(child!.written.filter((w) => w === 'stop\n')).toHaveLength(1);

    // Late info line from req 1 during stopping must be ignored
    child!.emitStdout('info depth 3 multipv 1 score cp 20 nodes 50 pv d2d4\n');
    expect(received).toHaveLength(0);

    // Once bestmove arrives, only request 50 should start
    child!.emitStdout('bestmove e2e4\n');
    expect(uci.getStatus()).toBe('searching');
    expect(child!.written.at(-2)).toBe('position fen fen50 moves e2e4\n');
    expect(child!.written.at(-1)).toBe('go infinite\n');

    child!.emitStdout('info depth 4 multipv 1 score cp 12 nodes 99 pv e7e5\n');
    expect(received).toHaveLength(1);
    expect(received[0]?.requestId).toBe(50);
    expect(received[0]?.line.score).toEqual({ cp: -12 });

    uci.dispose();
  });

  it('restarts on unexpected exit, reports error, and never resends the offending input', async () => {
    const children: MockEngineChild[] = [];
    const errors: string[] = [];

    const uci = new UciProcess(
      { threads: 1, hashMb: 32, multiPv: 5 },
      { onError: (msg) => errors.push(msg) },
      () => {
        const c = new MockEngineChild();
        children.push(c);
        return c;
      }
    );

    uci.start('fake-sf.exe', 'bundled');
    children[0]!.emitStdout('uciok\nreadyok\n');
    uci.search({ requestId: 1, fen: 'bad-fen', moves: [], sideToMove: 'w' });

    children[0]!.emitStdout('info string CRITICAL ERROR: bad position\n');
    children[0]!.emit('close', 1, null);

    expect(errors).toEqual(['CRITICAL ERROR: bad position']);
    expect(uci.getStatus()).toBe('error');

    await new Promise((r) => setTimeout(r, 150));
    expect(children).toHaveLength(2);
    children[1]!.emitStdout('uciok\nreadyok\n');
    expect(uci.getStatus()).toBe('idle');
    // Offending input must NOT be resent on restart
    expect(children[1]!.written.some((w) => w.includes('bad-fen'))).toBe(false);

    uci.dispose();
  });
});

describe('LiveEngineController integration against real Stockfish 19', () => {
  it(
    'streams 5 lines, survives 50 rapid position changes without stale lines, and recovers from bad FEN and engine exit',
    async () => {
      const snapshots: AnalysisSnapshot[] = [];
      let resolveFinal50: ((snap: AnalysisSnapshot) => void) | null = null;
      let resolveRecovery: ((snap: AnalysisSnapshot) => void) | null = null;
      let targetId50 = 0;
      let targetRecoveryId = 0;

      const live = new LiveEngineController(
        {
          onAnalysisUpdate: (snap) => {
            snapshots.push(snap);
            if (targetId50 > 0 && snap.requestId === targetId50 && snap.lines.length >= 5) {
              resolveFinal50?.(snap);
              resolveFinal50 = null;
            }
            if (targetRecoveryId > 0 && snap.requestId === targetRecoveryId && snap.lines.length >= 5) {
              resolveRecovery?.(snap);
              resolveRecovery = null;
            }
          },
          onDiagnosticsUpdate: () => {}
        },
        { threads: 1, hashMb: 32 }
      );

      live.startBinary(REAL_STOCKFISH_PATH, 'bundled');

      // Wait for Stockfish 19 handshake
      await new Promise<void>((resolve, reject) => {
        const deadline = Date.now() + 5000;
        const check = () => {
          if (live.getStatus() === 'idle') return resolve();
          if (Date.now() > deadline) return reject(new Error('Stockfish handshake timeout'));
          setTimeout(check, 20);
        };
        check();
      });

      expect(live.getIdentity().idName).toBe('Stockfish 19');
      expect(live.getIdentity().evalFile).toBe('nn-1a298aa575a0.nnue');

      // 1) Fire 50 rapid position changes
      const fens = [
        'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
        'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3'
      ];

      targetId50 = 50;
      const final50Promise = new Promise<AnalysisSnapshot>((resolve, reject) => {
        resolveFinal50 = resolve;
        setTimeout(() => reject(new Error('Timed out waiting for 50th rapid search')), 8000);
      });

      for (let i = 1; i <= 50; i++) {
        const ack = live.analyze({
          requestId: i,
          fen: fens[i % fens.length]!,
          moves: []
        });
        expect(ack.accepted).toBe(true);
      }

      const final50Snap = await final50Promise;
      expect(final50Snap.requestId).toBe(50);
      expect(final50Snap.lines).toHaveLength(5);

      // Verify monotonic requestIds (no stale lines emitted after newer request)
      let maxSeen = 0;
      for (const s of snapshots) {
        expect(s.requestId).toBeGreaterThanOrEqual(maxSeen);
        maxSeen = s.requestId;
      }

      // 2) Bad FEN shows error and analysis still works afterwards
      const badAck = live.analyze({
        requestId: 51,
        fen: '8/8/8/8/8/8/8/8 w - - 0 1',
        moves: []
      });
      expect(badAck.accepted).toBe(false);
      expect(badAck.error).toBeTruthy();

      targetRecoveryId = 52;
      const recoveryPromise = new Promise<AnalysisSnapshot>((resolve, reject) => {
        resolveRecovery = resolve;
        setTimeout(() => reject(new Error('Timed out recovering after bad FEN')), 8000);
      });
      const goodAck = live.analyze({
        requestId: 52,
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        moves: ['e2e4', 'e7e5']
      });
      expect(goodAck.accepted).toBe(true);
      const recoveredSnap = await recoveryPromise;
      expect(recoveredSnap.lines).toHaveLength(5);
      expect(recoveredSnap.error).toBeNull();

      // 3) Force real Stockfish 19 CRITICAL ERROR exit and confirm automatic restart + recovery
      live.sendRawForTest('position fen 8/8/8/8/8/8/8/8 w - - 0 1');
      await new Promise<void>((resolve, reject) => {
        const deadline = Date.now() + 5000;
        const check = () => {
          if (live.getStatus() === 'idle') return resolve();
          if (Date.now() > deadline) return reject(new Error('Stockfish restart timeout after crash'));
          setTimeout(check, 25);
        };
        setTimeout(check, 150);
      });

      targetRecoveryId = 53;
      const postCrashPromise = new Promise<AnalysisSnapshot>((resolve, reject) => {
        resolveRecovery = resolve;
        setTimeout(() => reject(new Error('Timed out after engine crash recovery')), 8000);
      });
      live.analyze({
        requestId: 53,
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        moves: []
      });
      const postCrashSnap = await postCrashPromise;
      expect(postCrashSnap.lines).toHaveLength(5);

      live.dispose();
    },
    20000
  );
});
