import { motion } from 'framer-motion';
import { BookOpen, X } from 'lucide-react';
import stockfishLicense from '../../../engine/Copying.txt?raw';

interface AboutModalProps {
  onClose: () => void;
}

export function AboutModal({ onClose }: AboutModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/85 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-title"
        initial={{ opacity: 0, y: 8, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.18 }}
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-cyan-400/35 bg-[#0b1222]/98 shadow-[0_0_40px_rgba(0,240,255,0.16)]"
      >
        <header className="flex items-center justify-between border-b border-cyan-400/20 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-4 w-4 text-cyan-300" />
            <div>
              <h2 id="about-title" className="text-sm font-bold tracking-wider text-cyan-100 uppercase">
                About & Open-Source Licenses
              </h2>
              <p className="mt-0.5 text-[11px] text-zinc-400">Local analysis; network is only used when you request a game import.</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close About and licenses"
            onClick={onClose}
            className="rounded-lg border border-white/10 bg-[#060911]/80 p-1.5 text-zinc-400 transition hover:border-cyan-400/40 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="space-y-4 overflow-y-auto p-5 text-xs leading-relaxed text-zinc-300">
          <section className="rounded-xl border border-cyan-400/20 bg-[#060911]/70 p-3.5">
            <h3 className="font-semibold text-cyan-200">Stockfish 19</h3>
            <p className="mt-1">
              Chess engine distributed under the GNU General Public License, version 3. The complete
              license text is bundled with the engine as <code className="text-cyan-100">engine/Copying.txt</code>.
            </p>
            <p className="mt-1 text-zinc-400">Source: github.com/official-stockfish/Stockfish</p>
            <details className="mt-3 rounded-lg border border-white/10 bg-[#0b1222]/80">
              <summary className="cursor-pointer px-3 py-2 font-medium text-cyan-200">
                Read the bundled GNU GPL-3.0 license
              </summary>
              <pre className="max-h-64 overflow-auto border-t border-white/10 p-3 font-mono text-[10px] leading-relaxed whitespace-pre-wrap text-zinc-300">
                {stockfishLicense.trim()}
              </pre>
            </details>
          </section>

          <section className="rounded-xl border border-cyan-400/20 bg-[#060911]/70 p-3.5">
            <h3 className="font-semibold text-cyan-200">Lichess Opening Database</h3>
            <p className="mt-1">
              Opening names and ECO entries from <code className="text-cyan-100">lichess-org/chess-openings</code>,
              dedicated to the public domain under CC0 1.0 Universal.
            </p>
            <p className="mt-1 text-zinc-400">
              Source: github.com/lichess-org/chess-openings · License: creativecommons.org/publicdomain/zero/1.0/
            </p>
          </section>

          <p className="text-[11px] text-zinc-500">
            Interface icons are from Lucide (ISC). The chessboard component is react-chessboard (MIT).
            See <code className="text-zinc-300">THIRD_PARTY.md</code> for acknowledgements and distribution notes.
          </p>
        </div>
      </motion.section>
    </div>
  );
}
