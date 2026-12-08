import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const electronBinary = require('electron');

const DEV_PORT = 5173;
const DEV_URL = `http://127.0.0.1:${DEV_PORT}`;

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32', ...opts });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} exited with code ${code}`));
    });
  });
}

function waitForHttp(url, timeoutMs = 20000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timed out waiting for ${url}`));
          return;
        }
        setTimeout(check, 250);
      });
    };
    check();
  });
}

await run('npm', ['run', 'build:electron']);

const viteProc = spawn(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['vite', '--host', '127.0.0.1', '--port', String(DEV_PORT), '--strictPort'],
  { stdio: 'inherit', shell: process.platform === 'win32' }
);

let electronProc = null;
const cleanup = () => {
  if (electronProc && !electronProc.killed) electronProc.kill();
  if (!viteProc.killed) viteProc.kill();
};
process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);

try {
  await waitForHttp(DEV_URL);
  const childEnv = { ...process.env, ELECTRON_RENDERER_URL: DEV_URL };
  delete childEnv.ELECTRON_RUN_AS_NODE;
  electronProc = spawn(String(electronBinary), [path.resolve('.')], {
    stdio: 'inherit',
    env: childEnv
  });
  electronProc.on('exit', (code) => {
    cleanup();
    process.exit(code ?? 0);
  });
} catch (err) {
  console.error(err);
  cleanup();
  process.exit(1);
}
