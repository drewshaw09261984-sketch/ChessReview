import { useCallback, useEffect, useRef, useState } from 'react';
import type { AnalysisSnapshot, DbStatus, DiagnosticsState } from '../shared/types';
import { Footer } from './components/Layout/Footer';
import { DiagnosticsPanel, type StressTestResult } from './components/Review/DiagnosticsPanel';

const STARTPOS_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const RAPID_TEST_FENS = [
  STARTPOS_FEN,
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
  'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
  'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
  'r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4',
  'r1bqkbnr/1ppp1ppp/p1n5/4p3/B3P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 1 4',
  'r1bqkb1r/1ppp1ppp/p1n2n2/4p3/B3P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 5',
  'r1bqkb1r/1ppp1ppp/p1n2n2/4p3/B3P3/5N2/PPPP1PPP/RNBQ1RK1 b kq - 3 5'
];

const INITIAL_DIAGNOSTICS: DiagnosticsState = {
  engine: {
    idName: null,
    idAuthor: null,
    evalFile: null,
    binaryPath: null,
    source: 'none'
  },
  status: 'uninitialized',
  engineError: null,
  threads: 1,
  hashMb: 128,
  db: null
};

export function App() {
  const [diagnostics, setDiagnostics] = useState<DiagnosticsState>(INITIAL_DIAGNOSTICS);
  const [analysis, setAnalysis] = useState<AnalysisSnapshot | null>(null);
  const [stressRunning, setStressRunning] = useState(false);
  const [stressResult, setStressResult] = useState<StressTestResult | null>(null);

  const latestRequestIdRef = useRef(0);
  const stressStaleLinesRef = useRef(0);
  const stressStaleSnapshotsRef = useRef(0);
  const stressTargetIdRef = useRef<number | null>(null);
  const stressStartTimeRef = useRef<number>(0);

  const analyzePosition = useCallback(async (fen: string, moves: string[] = []): Promise<number> => {
    const nextId = latestRequestIdRef.current + 1;
    latestRequestIdRef.current = nextId;
    await window.chessReview.analyzePosition({
      requestId: nextId,
      fen,
      moves
    });
    return nextId;
  }, []);

  useEffect(() => {
    const unsubAnalysis = window.chessReview.onAnalysisUpdate((snapshot) => {
      if (snapshot.requestId < latestRequestIdRef.current) {
        stressStaleSnapshotsRef.current += 1;
        if (snapshot.lines.length > 0) {
          stressStaleLinesRef.current += 1;
        }
        return;
      }
      setAnalysis(snapshot);

      if (
        stressTargetIdRef.current !== null &&
        snapshot.requestId === stressTargetIdRef.current &&
        snapshot.lines.length >= 5
      ) {
        const targetId = stressTargetIdRef.current;
        stressTargetIdRef.current = null;
        setStressRunning(false);
        setStressResult({
          sent: 50,
          finalRequestId: targetId,
          staleLines: stressStaleLinesRef.current,
          staleSnapshots: stressStaleSnapshotsRef.current,
          receivedLines: snapshot.lines.length,
          completed: true,
          elapsedMs: Date.now() - stressStartTimeRef.current,
          error: snapshot.error
        });
      }
    });

    const unsubDiag = window.chessReview.onDiagnosticsUpdate((state) => {
      setDiagnostics(state);
    });

    void window.chessReview.getDiagnosticsState().then((state) => {
      setDiagnostics(state);
      if (state.status !== 'missing') {
        void analyzePosition(STARTPOS_FEN, []);
      }
    });

    return () => {
      unsubAnalysis();
      unsubDiag();
    };
  }, [analyzePosition]);

  const handleAnalyze = useCallback(
    async (fen: string, moves: string[]) => {
      await analyzePosition(fen, moves);
    },
    [analyzePosition]
  );

  const handleStop = useCallback(async () => {
    await window.chessReview.stopAnalysis();
  }, []);

  const handleRunRapidStress = useCallback(async () => {
    setStressRunning(true);
    stressStaleLinesRef.current = 0;
    stressStaleSnapshotsRef.current = 0;
    stressStartTimeRef.current = Date.now();
    setStressResult(null);

    const startId = latestRequestIdRef.current;
    const targetId = startId + 50;
    stressTargetIdRef.current = targetId;

    const promises: Promise<unknown>[] = [];
    for (let i = 0; i < 50; i++) {
      const nextId = startId + i + 1;
      latestRequestIdRef.current = nextId;
      const fen = RAPID_TEST_FENS[i % RAPID_TEST_FENS.length] ?? STARTPOS_FEN;
      promises.push(
        window.chessReview.analyzePosition({
          requestId: nextId,
          fen,
          moves: []
        })
      );
    }

    await Promise.all(promises);

    setTimeout(() => {
      if (stressTargetIdRef.current === targetId) {
        stressTargetIdRef.current = null;
        setStressRunning(false);
        setStressResult({
          sent: 50,
          finalRequestId: targetId,
          staleLines: stressStaleLinesRef.current,
          staleSnapshots: stressStaleSnapshotsRef.current,
          receivedLines: 0,
          completed: false,
          elapsedMs: Date.now() - stressStartTimeRef.current,
          error: 'Timed out waiting for 5 lines on final position.'
        });
      }
    }, 8000);
  }, []);

  const handleRunBadFenRecoveryTest = useCallback(async () => {
    await analyzePosition('8/8/8/8/8/8/8/8 w - - 0 1', []);
    await new Promise((resolve) => setTimeout(resolve, 250));
    await analyzePosition(STARTPOS_FEN, []);
  }, [analyzePosition]);

  const handleRunDbCheck = useCallback(async (): Promise<DbStatus> => {
    const db = await window.chessReview.runDbCheck();
    setDiagnostics((prev) => ({ ...prev, db }));
    return db;
  }, []);

  const handleSelectBinary = useCallback(async () => {
    const state = await window.chessReview.selectEngineBinary();
    setDiagnostics(state);
  }, []);

  const handleRestartEngine = useCallback(async () => {
    const state = await window.chessReview.restartEngine();
    setDiagnostics(state);
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-[#262421] text-zinc-100">
      <DiagnosticsPanel
        diagnostics={diagnostics}
        analysis={analysis}
        stressResult={stressResult}
        stressRunning={stressRunning}
        onAnalyze={handleAnalyze}
        onStop={handleStop}
        onRunRapidStress={handleRunRapidStress}
        onRunBadFenRecoveryTest={handleRunBadFenRecoveryTest}
        onRunDbCheck={handleRunDbCheck}
        onSelectBinary={handleSelectBinary}
        onRestartEngine={handleRestartEngine}
      />
      <Footer
        engine={diagnostics.engine}
        status={diagnostics.status}
        threads={diagnostics.threads}
        hashMb={diagnostics.hashMb}
      />
    </div>
  );
}
