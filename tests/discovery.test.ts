import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { discoverEngineBinary } from '../electron/engine/discovery';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crp-discovery-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('discoverEngineBinary', () => {
  it('finds bundled Stockfish binary in dev (<appRoot>/engine) and packaged (<resourcesPath>/engine)', () => {
    const root = makeTempDir();
    const devEngineDir = path.join(root, 'engine');
    fs.mkdirSync(devEngineDir);
    fs.writeFileSync(path.join(devEngineDir, 'Copying.txt'), 'gpl');
    fs.writeFileSync(path.join(devEngineDir, 'stockfish-windows-x86-64-universal.exe'), 'exe');

    const devRes = discoverEngineBinary({
      isPackaged: false,
      appRoot: root,
      resourcesPath: path.join(root, 'resources'),
      platform: 'win32'
    });
    expect(devRes.source).toBe('bundled');
    expect(devRes.binaryPath).toBe(path.join(devEngineDir, 'stockfish-windows-x86-64-universal.exe'));

    const resDir = path.join(root, 'resources');
    const pkgEngineDir = path.join(resDir, 'engine');
    fs.mkdirSync(pkgEngineDir, { recursive: true });
    fs.writeFileSync(path.join(pkgEngineDir, 'stockfish.exe'), 'exe');

    const pkgRes = discoverEngineBinary({
      isPackaged: true,
      appRoot: root,
      resourcesPath: resDir,
      platform: 'win32'
    });
    expect(pkgRes.source).toBe('bundled');
    expect(pkgRes.binaryPath).toBe(path.join(pkgEngineDir, 'stockfish.exe'));
  });

  it('falls back to customPath when engine folder is empty and returns none if absent', () => {
    const root = makeTempDir();
    const customExe = path.join(root, 'custom-sf.exe');
    fs.writeFileSync(customExe, 'exe');

    const customRes = discoverEngineBinary({
      isPackaged: false,
      appRoot: root,
      resourcesPath: root,
      customPath: customExe,
      platform: 'win32'
    });
    expect(customRes.source).toBe('custom');
    expect(customRes.binaryPath).toBe(customExe);

    const missingRes = discoverEngineBinary({
      isPackaged: false,
      appRoot: root,
      resourcesPath: root,
      customPath: path.join(root, 'does-not-exist.exe'),
      platform: 'win32'
    });
    expect(missingRes.source).toBe('none');
    expect(missingRes.binaryPath).toBeNull();
  });
});
