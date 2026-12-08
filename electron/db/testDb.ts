import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import type { DbStatus } from '../../shared/types';

export class TestDatabaseManager {
  private readonly dbPath: string;
  private db: Database.Database | null = null;

  constructor(userDataDir: string) {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.dbPath = path.join(userDataDir, 'chess-review.db');
  }

  getPath(): string {
    return this.dbPath;
  }

  runHealthCheck(): DbStatus {
    try {
      if (!this.db) {
        this.db = new Database(this.dbPath);
        this.db.pragma('journal_mode = WAL');
        this.db.pragma('foreign_keys = ON');
      }

      const journalRow = this.db.pragma('journal_mode', { simple: true });
      const userVersionRow = this.db.pragma('user_version', { simple: true });
      const journalMode = typeof journalRow === 'string' ? journalRow : String(journalRow ?? 'unknown');
      const userVersion = typeof userVersionRow === 'number' ? userVersionRow : Number(userVersionRow ?? 0);

      this.db.exec(
        'CREATE TABLE IF NOT EXISTS _phase1_health (id INTEGER PRIMARY KEY CHECK (id = 1), checked_at TEXT NOT NULL)'
      );

      const stamp = new Date().toISOString();
      this.db
        .prepare(
          'INSERT INTO _phase1_health (id, checked_at) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET checked_at = excluded.checked_at'
        )
        .run(stamp);

      const readRow = this.db
        .prepare('SELECT checked_at FROM _phase1_health WHERE id = 1')
        .get() as { checked_at: string } | undefined;

      const countRow = this.db
        .prepare('SELECT COUNT(*) AS cnt FROM _phase1_health')
        .get() as { cnt: number } | undefined;

      const roundTripOk = readRow?.checked_at === stamp;

      return {
        ok: roundTripOk,
        path: this.dbPath,
        journalMode,
        userVersion,
        testRoundTripOk: roundTripOk,
        rowCount: countRow?.cnt ?? 0,
        error: roundTripOk ? null : 'Round-trip read/write verification failed.'
      };
    } catch (err) {
      return {
        ok: false,
        path: this.dbPath,
        journalMode: 'error',
        userVersion: 0,
        testRoundTripOk: false,
        rowCount: 0,
        error: err instanceof Error ? err.message : 'Unknown SQLite error'
      };
    }
  }

  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}
