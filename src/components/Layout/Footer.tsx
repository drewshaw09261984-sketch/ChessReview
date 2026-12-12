import { Cpu } from 'lucide-react';
import type { EngineIdentity, EngineStatus } from '../../../shared/types';

interface FooterProps {
  engine: EngineIdentity;
  status: EngineStatus;
  threads: number;
  hashMb: number;
  onOpenAbout: () => void;
}

export function Footer({ engine, status, threads, hashMb, onOpenAbout }: FooterProps) {
  return (
    <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-cyan-400/20 bg-[#060911]/95 px-4 py-2 text-xs text-zinc-400 backdrop-blur-md">
      <div className="flex items-center gap-2">
        <Cpu className="h-3.5 w-3.5 text-cyan-400" />
        <span className="font-medium text-zinc-200">{engine.idName ?? 'Stockfish (not loaded)'}</span>
        <span className="text-zinc-700">|</span>
        <span>
          EvalFile:{' '}
          <code className="rounded border border-cyan-400/20 bg-[#0b1222] px-1.5 py-0.5 text-cyan-200/90">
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
        <span className="rounded border border-cyan-400/25 bg-[#0b1222] px-2 py-0.5 text-[11px] uppercase tracking-wide text-cyan-300">
          {status}
        </span>
        <button
          type="button"
          title="View open-source acknowledgements and license text"
          onClick={onOpenAbout}
          className="text-cyan-300/80 transition hover:text-cyan-100 focus-visible:outline focus-visible:outline-1 focus-visible:outline-cyan-300"
        >
          Open-source licenses
        </button>
      </div>
    </footer>
  );
}
