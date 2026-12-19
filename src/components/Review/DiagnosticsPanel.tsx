import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  FolderOpen,
  Play,
  RefreshCw,
  Square,
  Zap
} from 'lucide-react';
import type { AnalysisSnapshot, DbStatus, DiagnosticsState } from '../../../shared/types';
import { formatScore, scoreToWhiteWinProb } from '../../../shared/winProb';

export interface StressTestResult {
  sent: number;
  finalRequestId: number;
  staleLines: number;
  staleSnapshots: number;
  receivedLines: number;
  completed: boolean;
  elapsedMs: number;
  error: string | null;
}

interface DiagnosticsPanelProps {
  diagnostics: DiagnosticsState;
  analysis: AnalysisSnapshot | null;
  stressResult: StressTestResult | null;
  stressRunning: boolean;
  onAnalyze: (fen: string, moves: string[]) => Promise<void>;
  onStop: () => Promise<void>;
  onRunRapidStress: () => Promise<void>;
  onRunBadFenRecoveryTest: () => Promise<void>;
  onRunDbCheck: () => Promise<DbStatus>;
  onSelectBinary: () => Promise<void>;
  onRestartEngine: () => Promise<void>;
}

const STARTPOS_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const BLACK_TO_MOVE_FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 2 3';
const MATE_IN_ONE_FEN = '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1';
const CHECKMATE_FEN = '6k1/4Rppp/8/8/8/8/5PPP/6K1 b - - 1 1';
const INVALID_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';

function formatNodes(nodes: number): string {
  if (nodes >= 1_000_000) return `${(nodes / 1_000_000).toFixed(1)}M`;
  if (nodes >= 1_000) return `${(nodes / 1_000).toFixed(1)}k`;
  return String(nodes);
}

export function DiagnosticsPanel({
  diagnostics,
  analysis,
  stressResult,
  stressRunning,
  onAnalyze,
  onStop,
  onRunRapidStress,
  onRunBadFenRecoveryTest,
  onRunDbCheck,
  onSelectBinary,
  onRestartEngine
}: DiagnosticsPanelProps) {
  const [fenInput, setFenInput] = useState(STARTPOS_FEN);
  const [movesInput, setMovesInput] = useState('');

  const parsedMoves = movesInput
    .trim()
    .split(/\s+/)
    .filter((m) => m.length > 0);

  const displayError = analysis?.error ?? diagnostics.engineError;
  const db = diagnostics.db;

  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-5">
      {/* Engine & Discovery Card */}
      <section className="rounded-2xl border border-cyan-400/25 bg-[#0b1222]/85 p-4 shadow-[0_0_24px_rgba(0,240,255,0.08)] backdrop-blur-md">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div className="col-start-2 text-center">
            <div className="flex items-center justify-center gap-2.5">
            <Activity className="h-5 w-5 text-cyan-400" />
            <div className="text-left">
              <h1 className="text-base font-semibold text-zinc-100">
                Phase 1 Diagnostics — Engine, IPC &amp; SQLite
              </h1>
              <p className="text-xs text-zinc-400">
                Live MultiPV 5 streaming, FEN pre-validation, rapid-switch stress check, and WAL DB verification
              </p>
            </div>
          </div>
          </div>

          <div className="col-start-3 flex flex-wrap items-center justify-self-end gap-2">
            <button
              type="button"
              onClick={() => void onSelectBinary()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/25 bg-[#060911]/85 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-cyan-300"
            >
              <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
              Select Engine…
            </button>
            <button
              type="button"
              onClick={() => void onRestartEngine()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/25 bg-[#060911]/85 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-cyan-300"
            >
              <RefreshCw className="h-3.5 w-3.5 text-cyan-400" />
              Restart Engine
            </button>
          </div>
        </div>

        <div className="mt-3 grid gap-2 rounded-lg border border-white/10 bg-[#060911]/80 p-3 text-xs sm:grid-cols-3">
          <div>
            <span className="text-zinc-500">Binary Source:</span>{' '}
            <span className="font-medium text-zinc-200">{diagnostics.engine.source}</span>
          </div>
          <div className="sm:col-span-2 truncate">
            <span className="text-zinc-500">Path:</span>{' '}
            <code className="text-zinc-300" title={diagnostics.engine.binaryPath ?? ''}>
              {diagnostics.engine.binaryPath ?? 'Not found'}
            </code>
          </div>
        </div>
      </section>

      {/* Controls Card */}
      <section className="rounded-2xl border border-cyan-400/25 bg-[#0b1222]/85 p-4 shadow-[0_0_24px_rgba(0,240,255,0.08)] backdrop-blur-md">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-medium text-zinc-400" htmlFor="fen-input">
              FEN Position
            </label>
            <input
              id="fen-input"
              type="text"
              value={fenInput}
              onChange={(e) => setFenInput(e.target.value)}
              className="w-full rounded-lg border border-cyan-400/25 bg-[#060911]/85 px-3 py-2 font-mono text-xs text-zinc-100 focus:border-cyan-400 focus:outline-none"
              placeholder="Enter FEN string"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-400" htmlFor="moves-input">
              UCI Moves (optional)
            </label>
            <input
              id="moves-input"
              type="text"
              value={movesInput}
              onChange={(e) => setMovesInput(e.target.value)}
              className="w-full rounded-lg border border-cyan-400/25 bg-[#060911]/85 px-3 py-2 font-mono text-xs text-zinc-100 focus:border-cyan-400 focus:outline-none"
              placeholder="e.g. e2e4 e7e5"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void onAnalyze(fenInput, parsedMoves)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400"
          >
            <Play className="h-3.5 w-3.5" />
            Analyze (Top 5)
          </button>
          <button
            type="button"
            onClick={() => void onStop()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#060911]/85 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-rose-400/40"
          >
            <Square className="h-3.5 w-3.5 text-rose-400" />
            Stop
          </button>

          <span className="mx-1 h-4 w-px bg-white/10" />

          <button
            type="button"
            onClick={() => {
              setFenInput(STARTPOS_FEN);
              setMovesInput('');
              void onAnalyze(STARTPOS_FEN, []);
            }}
            className="rounded-md border border-white/10 bg-[#060911]/85 px-2.5 py-1 text-xs text-zinc-300 hover:border-cyan-400/40"
          >
            Startpos
          </button>
          <button
            type="button"
            onClick={() => {
              setFenInput(BLACK_TO_MOVE_FEN);
              setMovesInput('');
              void onAnalyze(BLACK_TO_MOVE_FEN, []);
            }}
            className="rounded-md border border-white/10 bg-[#060911]/85 px-2.5 py-1 text-xs text-zinc-300 hover:border-cyan-400/40"
          >
            Black to Move
          </button>
          <button
            type="button"
            onClick={() => {
              setFenInput(MATE_IN_ONE_FEN);
              setMovesInput('');
              void onAnalyze(MATE_IN_ONE_FEN, []);
            }}
            className="rounded-md border border-white/10 bg-[#060911]/85 px-2.5 py-1 text-xs text-zinc-300 hover:border-cyan-400/40"
          >
            Mate in 1
          </button>
          <button
            type="button"
            onClick={() => {
              setFenInput(CHECKMATE_FEN);
              setMovesInput('');
              void onAnalyze(CHECKMATE_FEN, []);
            }}
            className="rounded-md border border-white/10 bg-[#060911]/85 px-2.5 py-1 text-xs text-zinc-300 hover:border-cyan-400/40"
          >
            Checkmate
          </button>
          <button
            type="button"
            onClick={() => {
              setFenInput(INVALID_FEN);
              setMovesInput('');
              void onAnalyze(INVALID_FEN, []);
            }}
            className="rounded-md bg-rose-950/60 px-2.5 py-1 text-xs text-rose-200 hover:bg-rose-900/60"
          >
            Bad FEN
          </button>

          <span className="mx-1 h-4 w-px bg-white/10" />

          <button
            type="button"
            disabled={stressRunning}
            onClick={() => void onRunRapidStress()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600/90 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-500 disabled:opacity-50"
          >
            <Zap className="h-3.5 w-3.5" />
            {stressRunning ? 'Running 50 Changes…' : '50-Position Rapid Gate'}
          </button>
          <button
            type="button"
            onClick={() => void onRunBadFenRecoveryTest()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-950/40 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-900/40"
          >
            Bad FEN + Recovery Gate
          </button>
        </div>

        {displayError && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-950/50 p-3 text-xs text-rose-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{displayError}</span>
          </div>
        )}

        {stressResult && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#060911]/85 px-3 py-2 text-xs">
            <div className="flex items-center gap-2">
              <CheckCircle2
                className={`h-4 w-4 ${
                  stressResult.completed && stressResult.staleLines === 0 && !stressResult.error
                    ? 'text-emerald-400'
                    : 'text-amber-400'
                }`}
              />
              <span>
                Rapid Stress Test: sent <strong>{stressResult.sent}</strong> positions (final req #
                {stressResult.finalRequestId}), stale lines:{' '}
                <strong>{stressResult.staleLines}</strong> (dropped stale IPC:{' '}
                {stressResult.staleSnapshots}), final lines:{' '}
                <strong>{stressResult.receivedLines}</strong>, elapsed:{' '}
                <strong>{stressResult.elapsedMs}ms</strong>
              </span>
            </div>
            {stressResult.error && <span className="text-rose-300">{stressResult.error}</span>}
          </div>
        )}
      </section>

      {/* Main Grid: Top 5 Lines + SQLite DB */}
      <div className="grid flex-1 gap-4 lg:grid-cols-3">
        <section className="rounded-2xl border border-cyan-400/25 bg-[#0b1222]/85 p-4 shadow-[0_0_24px_rgba(0,240,255,0.08)] backdrop-blur-md lg:col-span-2">
          <div className="mb-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <h2 className="col-start-2 text-center text-sm font-semibold text-zinc-100">
              Live Top 5 Lines (White POV)
            </h2>
            <div className="col-start-3 flex items-center justify-self-end gap-2 text-xs text-zinc-400">
              <span>Req #{analysis?.requestId ?? 0}</span>
              <span className="text-zinc-600">|</span>
              <span>Turn: {analysis?.sideToMove === 'b' ? 'Black' : 'White'}</span>
              {analysis?.terminal && (
                <>
                  <span className="text-zinc-600">|</span>
                  <span className="rounded bg-amber-500/20 px-2 py-0.5 text-amber-200">
                    Terminal: {analysis.terminal.outcome}
                    {analysis.terminal.winner ? ` (${analysis.terminal.winner.toUpperCase()} wins)` : ''}
                  </span>
                </>
              )}
            </div>
          </div>

          {!analysis || analysis.lines.length === 0 ? (
            <div className="rounded-lg border border-dashed border-cyan-400/20 bg-[#060911]/75 p-6 text-center text-xs text-zinc-500">
              {analysis?.error
                ? 'Analysis halted due to validation/engine error. Load a valid FEN to resume.'
                : 'Waiting for engine lines…'}
            </div>
          ) : (
            <div className="space-y-2">
              {analysis.lines.map((line) => {
                const winPct = scoreToWhiteWinProb(line.score, analysis.terminal);
                const formatted = formatScore(line.score, analysis.terminal);
                return (
                  <div
                    key={line.multipv}
                    className="flex items-center gap-3 rounded-lg border border-white/5 bg-[#060911]/80 px-3 py-2"
                  >
                    <span className="w-6 text-center text-xs font-semibold text-cyan-300/75">
                      #{line.multipv}
                    </span>
                    <span
                      className={`w-16 rounded px-2 py-0.5 text-center font-mono text-xs font-bold ${
                        winPct >= 55
                          ? 'bg-zinc-100 text-zinc-900'
                          : winPct <= 45
                            ? 'bg-zinc-800 text-zinc-100'
                            : 'bg-zinc-600 text-zinc-100'
                      }`}
                    >
                      {formatted}
                    </span>
                    <div className="w-20 text-[11px] text-zinc-400">
                      <div>d{line.depth}</div>
                      <div>{formatNodes(line.nodes)} nodes</div>
                    </div>
                    <div className="min-w-0 flex-1 truncate font-mono text-xs text-zinc-200">
                      {line.pv.length > 0 ? line.pv.join(' ') : '(terminal position)'}
                    </div>
                    <div className="hidden w-16 text-right text-[11px] text-zinc-400 sm:block">
                      {winPct.toFixed(1)}% W
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-cyan-400/25 bg-[#0b1222]/85 p-4 shadow-[0_0_24px_rgba(0,240,255,0.08)] backdrop-blur-md">
          <div className="mb-3 grid grid-cols-[1fr_auto_1fr] items-center">
            <h2 className="col-start-2 inline-flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Database className="h-4 w-4 text-cyan-400" />
              SQLite Test DB
            </h2>
            <button
              type="button"
              onClick={() => void onRunDbCheck()}
              className="col-start-3 justify-self-end rounded-md border border-cyan-400/25 bg-[#060911]/85 px-2.5 py-1 text-xs text-zinc-200 hover:border-cyan-300"
            >
              Re-check DB
            </button>
          </div>

          {!db ? (
            <div className="rounded-lg bg-[#060911]/80 p-4 text-xs text-zinc-500">
              Checking database…
            </div>
          ) : (
            <dl className="space-y-2 rounded-lg border border-white/5 bg-[#060911]/80 p-3 text-xs">
              <div className="flex items-center justify-between">
                <dt className="text-zinc-500">Status</dt>
                <dd className={db.ok ? 'font-semibold text-emerald-400' : 'font-semibold text-rose-400'}>
                  {db.ok ? 'OK (WAL Round-Trip Verified)' : 'FAILED'}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-zinc-500">Journal Mode</dt>
                <dd className="font-mono text-zinc-200">{db.journalMode}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-zinc-500">PRAGMA user_version</dt>
                <dd className="font-mono text-zinc-200">{db.userVersion}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-zinc-500">Health Rows</dt>
                <dd className="font-mono text-zinc-200">{db.rowCount}</dd>
              </div>
              <div className="pt-1">
                <dt className="text-zinc-500">DB Path</dt>
                <dd className="mt-0.5 break-all font-mono text-[11px] text-zinc-300">{db.path}</dd>
              </div>
              {db.error && (
                <div className="rounded bg-rose-950/60 p-2 text-rose-200">{db.error}</div>
              )}
            </dl>
          )}
        </section>
      </div>
    </div>
  );
}
