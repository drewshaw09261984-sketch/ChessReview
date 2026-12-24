import fs from 'node:fs';
import path from 'node:path';
import { Chess } from 'chess.js';

const inputDir = process.argv[2];
if (!inputDir) {
  console.error('Usage: node scripts/build-openings.mjs <path-to-lichess-openings-dir>');
  process.exit(1);
}
const outFile = path.resolve('shared/data/openings.json');

export function fenToEpd(fen) {
  return fen.trim().split(/\s+/).slice(0, 4).join(' ');
}

const files = ['a.tsv', 'b.tsv', 'c.tsv', 'd.tsv', 'e.tsv'];
const bestByEpd = new Map(); // epd -> { eco, name, lineLen }

let totalLines = 0;

for (const file of files) {
  const raw = fs.readFileSync(path.join(inputDir, file), 'utf8');
  const lines = raw.split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]?.trim();
    if (!line) continue;
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    const eco = parts[0]?.trim() ?? '';
    const name = parts[1]?.trim() ?? '';
    const pgn = parts[2]?.trim() ?? '';
    if (!eco || !name || !pgn) continue;

    totalLines++;
    const chess = new Chess();
    chess.loadPgn(pgn);
    const history = chess.history({ verbose: true });
    const lineLen = history.length;

    const replay = new Chess();
    for (const move of history) {
      replay.move(move.san);
      const epd = fenToEpd(replay.fen());
      const existing = bestByEpd.get(epd);
      if (!existing || lineLen < existing.lineLen) {
        bestByEpd.set(epd, { eco, name, lineLen });
      }
    }
  }
}

const output = {};
for (const [epd, entry] of bestByEpd.entries()) {
  output[epd] = [entry.eco, entry.name];
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(output), 'utf8');

const sizeKb = (fs.statSync(outFile).size / 1024).toFixed(1);
console.log(
  `Built ${outFile}: ${bestByEpd.size} unique EPDs from ${totalLines} opening lines (${sizeKb} KB)`
);
