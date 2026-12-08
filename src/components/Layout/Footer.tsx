import { Cpu } from 'lucide-react';
import type { EngineIdentity, EngineStatus } from '../../../shared/types';

interface FooterProps {
  engine: EngineIdentity;
  status: EngineStatus;
  threads: number;
  hashMb: number;
}

export function Footer({ engine, status, threads, hashMb }: FooterProps) {
  return (
    <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#262421] px-4 py-2 text-xs text-zinc-400">
      <div className="flex items-center gap-2">
        <Cpu className="h-3.5 w-3.5 text-emerald-400" />
        <span className="font-medium text-zinc-200">{engine.idName ?? 'Stockfish (not loaded)'}</span>
        <span className="text-zinc-600">|</span>
        <span>
          EvalFile:{' '}
          <code className="rounded bg-black/30 px-1.5 py-0.5 text-zinc-300">
            {engine.evalFile ?? '—'}
          </code>
        </span>
      </div>

      <div className="flex items-center gap-3">
        <span>
          Threads: <strong className="text-zinc-200">{threads}</strong>
        </span>
        <span>
          Hash: <strong className="text-zinc-200">{hashMb} MB</strong>
        </span>
        <span className="rounded bg-[#302e2b] px-2 py-0.5 text-[11px] uppercase tracking-wide text-zinc-300">
          {status}
        </span>
        <span className="text-zinc-500">Stockfish (GPL-3.0)</span>
      </div>
    </footer>
  );
}
