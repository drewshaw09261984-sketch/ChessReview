import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build } from 'vite';

const outDir = path.resolve(process.cwd(), 'dist-electron');
mkdirSync(outDir, { recursive: true });
writeFileSync(
  path.join(outDir, 'package.json'),
  JSON.stringify({ type: 'commonjs' }, null, 2) + '\n',
  'utf8'
);

await build({
  configFile: false,
  logLevel: 'silent',
  build: {
    lib: {
      entry: path.resolve(process.cwd(), 'electron/preload.ts'),
      formats: ['cjs'],
      fileName: () => 'preload.js'
    },
    outDir: path.resolve(outDir, 'electron'),
    emptyOutDir: false,
    minify: false,
    rollupOptions: {
      external: ['electron']
    }
  }
});
