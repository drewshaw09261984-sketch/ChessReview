import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, FileText, Globe, Loader2, Upload, X } from 'lucide-react';
import type { ImportResult } from '../../../shared/types';
import { SAMPLE_FOOLS_MATE_PGN, SAMPLE_OPERA_PGN } from '../Review/ReviewSummary';

type ImportTab = 'paste' | 'chesscom' | 'lichess';

interface ImportModalProps {
  onClose: () => void;
  onImportComplete: (result: ImportResult) => void;
}

export function ImportModal({ onClose, onImportComplete }: ImportModalProps) {
  const [tab, setTab] = useState<ImportTab>('paste');
  const [pasteText, setPasteText] = useState('');
  const [chessComUser, setChessComUser] = useState('');
  const [lichessUser, setLichessUser] = useState('');
  const [limit, setLimit] = useState(15);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setStatusNote(null);
    try {
      const content = await file.text();
      setPasteText(content);
      setStatusNote(`Loaded "${file.name}" (${content.length.toLocaleString()} chars). Click Import to add games.`);
    } catch {
      setError(`Unable to read "${file.name}".`);
    }
  };

  const handlePasteSubmit = async () => {
    setError(null);
    setStatusNote(null);
    setLoading(true);
    try {
      const res = await window.chessReview.importPgnOrFen(pasteText);
      if (!res.ok) {
        setError(res.error ?? 'Import failed.');
        return;
      }
      onImportComplete(res);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to import this PGN/FEN.');
    } finally {
      setLoading(false);
    }
  };

  const handleRemoteSubmit = async (provider: 'chesscom' | 'lichess') => {
    setError(null);
    setStatusNote(null);
    const username = provider === 'chesscom' ? chessComUser.trim() : lichessUser.trim();
    if (!username) {
      setError(`Enter a ${provider === 'chesscom' ? 'Chess.com' : 'Lichess'} username.`);
      return;
    }

    setLoading(true);
    try {
      const res =
        provider === 'chesscom'
          ? await window.chessReview.importChessCom({ username, limit })
          : await window.chessReview.importLichess({ username, limit });

      if (!res.ok) {
        setError(res.error ?? 'Import failed.');
        return;
      }
      setStatusNote(
        `Imported ${res.importedCount} new${res.skippedDuplicateCount > 0 ? `, skipped ${res.skippedDuplicateCount} duplicate${res.skippedDuplicateCount === 1 ? '' : 's'}` : ''}.`
      );
      onImportComplete(res);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Unable to contact ${provider === 'chesscom' ? 'Chess.com' : 'Lichess'}. Check your network connection.`
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      data-testid="import-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#060911]/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.14 }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-xl rounded-2xl border border-cyan-400/35 bg-[#0b1222]/95 p-5 shadow-[0_0_40px_rgba(0,240,255,0.18)]"
      >
        <div className="mb-4 flex items-center justify-between border-b border-cyan-400/20 pb-3">
          <div>
            <h2 className="text-sm font-bold tracking-wider text-cyan-200 uppercase">
              Import Games / Position
            </h2>
            <p className="text-[11px] text-zinc-400">
              Paste PGN/FEN or import recent games from Chess.com &amp; Lichess
            </p>
          </div>
          <button
            type="button"
            aria-label="Close import modal"
            onClick={onClose}
            className="rounded-lg border border-white/10 bg-[#060911]/80 p-1.5 text-zinc-400 hover:border-cyan-400/40 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="mb-4 flex items-center gap-1.5 rounded-xl border border-cyan-400/20 bg-[#060911]/85 p-1 text-xs">
          <button
            type="button"
            onClick={() => {
              setTab('paste');
              setError(null);
            }}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
              tab === 'paste' ? 'bg-cyan-400/20 text-cyan-100 ring-1 ring-cyan-400/50' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            PGN / FEN
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('chesscom');
              setError(null);
            }}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
              tab === 'chesscom' ? 'bg-cyan-400/20 text-cyan-100 ring-1 ring-cyan-400/50' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            Chess.com
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('lichess');
              setError(null);
            }}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
              tab === 'lichess' ? 'bg-cyan-400/20 text-cyan-100 ring-1 ring-cyan-400/50' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            Lichess
          </button>
        </div>

        {tab === 'paste' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="text-zinc-400">Samples:</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pgn,.txt"
                  className="hidden"
                  onChange={(e) => {
                    void handleFileUpload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded border border-cyan-400/35 bg-cyan-500/10 px-2 py-0.5 text-cyan-200 hover:bg-cyan-500/20"
                >
                  <Upload className="h-3 w-3" />
                  Upload .pgn
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setPasteText(SAMPLE_OPERA_PGN)}
                  className="rounded border border-white/10 bg-[#060911]/85 px-2 py-0.5 text-zinc-300 hover:border-cyan-400/40"
                >
                  Opera Game
                </button>
                <button
                  type="button"
                  onClick={() => setPasteText(SAMPLE_FOOLS_MATE_PGN)}
                  className="rounded border border-white/10 bg-[#060911]/85 px-2 py-0.5 text-zinc-300 hover:border-cyan-400/40"
                >
                  Fool&apos;s Mate
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPasteText('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3')
                  }
                  className="rounded border border-white/10 bg-[#060911]/85 px-2 py-0.5 text-zinc-300 hover:border-cyan-400/40"
                >
                  Sample FEN
                </button>
              </div>
            </div>

            <textarea
              data-testid="import-paste-input"
              rows={6}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="Paste full PGN or a 6-field FEN string..."
              className="w-full rounded-xl border border-cyan-400/25 bg-[#060911]/90 p-3 font-mono text-xs text-zinc-100 focus:border-cyan-400 focus:outline-none"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => void handlePasteSubmit()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Import PGN / FEN
              </button>
            </div>
          </div>
        )}

        {(tab === 'chesscom' || tab === 'lichess') && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-zinc-400">
                  {tab === 'chesscom' ? 'Chess.com Username' : 'Lichess Username'}
                </label>
                <input
                  type="text"
                  value={tab === 'chesscom' ? chessComUser : lichessUser}
                  onChange={(e) =>
                    tab === 'chesscom'
                      ? setChessComUser(e.target.value)
                      : setLichessUser(e.target.value)
                  }
                  placeholder={tab === 'chesscom' ? 'e.g. hikaru' : 'e.g. DrNykterstein'}
                  className="w-full rounded-lg border border-cyan-400/25 bg-[#060911]/90 px-3 py-2 text-xs text-zinc-100 focus:border-cyan-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-400">Max Games</label>
                <select
                  value={limit}
                  onChange={(e) => setLimit(Number(e.target.value))}
                  className="w-full rounded-lg border border-cyan-400/25 bg-[#060911]/90 px-3 py-2 text-xs text-zinc-100 focus:border-cyan-400 focus:outline-none"
                >
                  <option value={10}>10 games</option>
                  <option value={15}>15 games</option>
                  <option value={25}>25 games</option>
                  <option value={50}>50 games</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleRemoteSubmit(tab)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Fetch Games
              </button>
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-950/50 p-3 text-xs text-rose-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {statusNote && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/40 p-3 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{statusNote}</span>
          </div>
        )}
      </motion.div>
    </div>
  );
}
