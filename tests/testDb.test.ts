import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { TestDatabaseManager } from '../electron/db/testDb';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('TestDatabaseManager', () => {
  it('opens SQLite test DB in WAL mode and passes round-trip read/write', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crp-db-'));
    tempDirs.push(dir);

    const db = new TestDatabaseManager(dir);
    const status = db.runHealthCheck();
    db.close();

    expect(status.ok).toBe(true);
    expect(status.journalMode).toBe('wal');
    expect(status.userVersion).toBe(0);
    expect(status.testRoundTripOk).toBe(true);
    expect(status.rowCount).toBe(1);
    expect(status.error).toBeNull();
    expect(fs.existsSync(status.path)).toBe(true);
  });
});
