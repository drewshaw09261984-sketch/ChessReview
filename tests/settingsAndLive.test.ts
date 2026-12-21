import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AppDatabase } from '../electron/db/database';
import { LiveEngineController } from '../electron/engine/live';
import type { AnalysisSnapshot, DiagnosticsState } from '../shared/types';

const REAL_STOCKFISH_PATH = path.resolve(
  process.cwd(),
  'engine',
  'stockfish-windows-x86-64-universal.exe'
);

const STARTPOS_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('Settings persistence and live engine reconfiguration', () => {
  it('persists threads, hash, review preset, board theme, and piece style across DB reopen', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-review-settings-'));
    const dbPath = path.join(tmpDir, 'settings.sqlite');

    try {
      const db1 = new AppDatabase(dbPath);
      const defaults = db1.getAppSettings(4);
      expect(defaults).toEqual({
        threads: 4,
        hashMb: 128,
        reviewPreset: 'fast',
        boardTheme: 'slate_blue',
        pieceStyle: 'classic',
        appTheme: 'cyan-hud'
      });

      db1.saveAppSettings({
        threads: 2,
        hashMb: 256,
        reviewPreset: 'deep',
        boardTheme: 'cyberpunk-neon',
        pieceStyle: 'cyber',
        appTheme: 'crimson-tactical'
      });
      db1.close();

      const db2 = new AppDatabase(dbPath);
      const reloaded = db2.getAppSettings(4);
      expect(reloaded).toEqual({
        threads: 2,
        hashMb: 256,
        reviewPreset: 'deep',
        boardTheme: 'cyberpunk-neon',
        pieceStyle: 'cyber',
        appTheme: 'crimson-tactical'
      });
      db2.close();
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      } catch {
        // Ignore transient Windows SQLite WAL handle cleanup locks
      }
    }
  });

  it('updates threads and hash while live Stockfish 19 is actively searching without crashing', async () => {
    const snapshots: AnalysisSnapshot[] = [];
    const diagnostics: DiagnosticsState[] = [];

    const controller = new LiveEngineController(
      {
        onAnalysisUpdate: (s) => snapshots.push(s),
        onDiagnosticsUpdate: (d) => diagnostics.push(d)
      },
      { threads: 1, hashMb: 32 }
    );

    try {
      controller.startBinary(REAL_STOCKFISH_PATH, 'bundled');

      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Engine did not become ready')), 10000);
        const check = setInterval(() => {
          const latest = diagnostics[diagnostics.length - 1];
          if (latest && latest.status === 'idle') {
            clearInterval(check);
            clearTimeout(timeout);
            resolve();
          }
        }, 50);
      });

      const ack = controller.analyze({
        requestId: 1,
        fen: STARTPOS_FEN,
        moves: []
      });
      expect(ack.accepted).toBe(true);

      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Initial search did not stream 5 lines')), 10000);
        const check = setInterval(() => {
          const latest = snapshots[snapshots.length - 1];
          if (latest && latest.requestId === 1 && latest.lines.length >= 5) {
            clearInterval(check);
            clearTimeout(timeout);
            resolve();
          }
        }, 50);
      });

      const beforeUpdateCount = snapshots.length;
      controller.updateSettings({ threads: 2, hashMb: 64 });

      const diagAfter = diagnostics[diagnostics.length - 1];
      expect(diagAfter?.threads).toBe(2);
      expect(diagAfter?.hashMb).toBe(64);
      expect(diagAfter?.engineError).toBeNull();

      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Search did not resume after settings update')), 10000);
        const check = setInterval(() => {
          const recent = snapshots.slice(beforeUpdateCount);
          const resumed = recent.find((s) => s.requestId === 1 && s.lines.length >= 5);
          if (resumed) {
            clearInterval(check);
            clearTimeout(timeout);
            resolve();
          }
        }, 50);
      });
    } finally {
      controller.dispose();
    }
  }, 20000);
});
