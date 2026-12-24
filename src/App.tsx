import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Chess } from 'chess.js';
import { AlertTriangle, Pause, Play, X } from 'lucide-react';
import { cycleAlternativeLine, isAnalysisCurrent, type AlternativeLineSelection } from '../shared/boardSync';
import { generateCoachFeedback, type CoachFeedback } from '../shared/coach';
import { getBoardShortcut } from './keyboardShortcuts';
import {
  buildMoveTreeFromPgn,
  buildMoveTreeFromPositions,
  createMoveTree,
  cycleVariation,
  deleteVariation,
  exportMainLineToPgn,
  findNode,
  getCurrentNode,
  getPathToNode,
  getPly,
  getUciHistoryToNode,
  goBack,
  goForward,
  goToEnd,
  goToNode,
  goToStart,
  isMainLineNode,
  playMove,
  promoteVariation,
  setNodeClassification,
  type MoveTreeState
} from '../shared/moveTree';
import { extractRetryTargets, getRetryHintDetails } from '../shared/retryDrill';
import { classifyTimeControl } from '../shared/timeControl';
import type {
  AnalysisSnapshot,
  AppSettings,
  AutoReviewQueueStatus,
  DbStatus,
  DiagnosticsState,
  GameRecord,
  ImportResult,
  LibraryGameItem,
  ReviewPreset,
  ReviewProgressEvent,
  SavedReviewRecord
} from '../shared/types';
import { soundEngine } from './audio/soundEngine';
import { ChessBoardPanel } from './components/Board/ChessBoardPanel';
import { LibrarySidebar } from './components/Layout/LibrarySidebar';
import { BrandExtrudedLogo } from './components/Layout/StitchChrome';
import { CoachCard } from './components/Review/CoachCard';
import type { StressTestResult } from './components/Review/DiagnosticsPanel';
import { EvalGraph } from './components/Review/EvalGraph';
import { MoveList } from './components/Review/MoveList';
import { RetryDrillPanel, type ActiveDrillState } from './components/Review/RetryDrillPanel';
import { ReviewSummary } from './components/Review/ReviewSummary';
import { TopLinesPanel, type BoardPreviewPayload } from './components/Review/TopLinesPanel';

const ImportModal = lazy(() =>
  import('./components/Modals/ImportModal').then((m) => ({ default: m.ImportModal }))
);
const AboutModal = lazy(() =>
  import('./components/Modals/AboutModal').then((m) => ({ default: m.AboutModal }))
);
const SettingsModal = lazy(() =>
  import('./components/Modals/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const DiagnosticsPanel = lazy(() =>
  import('./components/Review/DiagnosticsPanel').then((m) => ({ default: m.DiagnosticsPanel }))
);
const StatsView = lazy(() =>
  import('./components/Stats/StatsView').then((m) => ({ default: m.StatsView }))
);

type ActiveTab = 'board' | 'stats' | 'diagnostics';

const STARTPOS_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const MAX_BOARD_SIZE = 960;
const MIN_BOARD_SIZE = 260;
const RESERVED_BOARD_HEIGHT = 150;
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

interface FollowUpPlaybackState {
  frames: BoardPreviewPayload[];
  stepIndex: number;
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('board');
  const [diagnostics, setDiagnostics] = useState<DiagnosticsState>(INITIAL_DIAGNOSTICS);
  const [analysis, setAnalysis] = useState<AnalysisSnapshot | null>(null);
  const [appError, setAppError] = useState<string | null>(null);
  const [stressRunning, setStressRunning] = useState(false);
  const [stressResult, setStressResult] = useState<StressTestResult | null>(null);

  const [tree, setTree] = useState<MoveTreeState>(() => createMoveTree(STARTPOS_FEN));
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [showArrows, setShowArrows] = useState(true);
  const [selectedAlternativeLine, setSelectedAlternativeLine] =
    useState<AlternativeLineSelection>(null);
  const [isAutoplaying, setIsAutoplaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [boardRequestId, setBoardRequestId] = useState(0);

  const [hoverPreview, setHoverPreview] = useState<BoardPreviewPayload | null>(null);
  const [followUpPlayback, setFollowUpPlayback] = useState<FollowUpPlaybackState | null>(null);

  const [reviewPreset, setReviewPreset] = useState<ReviewPreset>('fast');
  const [reviewProgress, setReviewProgress] = useState<ReviewProgressEvent | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [activeReview, setActiveReview] = useState<SavedReviewRecord | null>(null);

  const [libraryOpen, setLibraryOpen] = useState(true);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const [libraryGames, setLibraryGames] = useState<LibraryGameItem[]>([]);
  const [activeGameId, setActiveGameId] = useState<number | null>(null);
  const [activeGame, setActiveGame] = useState<GameRecord | null>(null);
  const [appSettings, setAppSettings] = useState<AppSettings>({
    threads: 4,
    hashMb: 128,
    reviewPreset: 'fast',
    boardTheme: 'slate_blue',
    pieceStyle: 'classic',
    appTheme: 'cyan-hud'
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-app-theme', appSettings.appTheme);
    try {
      localStorage.setItem('chessin.appTheme', appSettings.appTheme);
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }, [appSettings.appTheme]);
  const [activeDrill, setActiveDrill] = useState<ActiveDrillState | null>(null);
  const [autoReviewStatus, setAutoReviewStatus] = useState<AutoReviewQueueStatus | null>(null);
  const [reviewRevision, setReviewRevision] = useState(0);
  const [libraryFilterJump, setLibraryFilterJump] = useState('');
  const [importToast, setImportToast] = useState<string | null>(null);
  const [activePlayerName, setActivePlayerName] = useState<string | null>(null);
  const [activePlayerAliases, setActivePlayerAliases] = useState<string[]>([]);

  useEffect(() => {
    void window.chessReview
      .getPlayerSettings()
      .then((ps) => {
        setActivePlayerName(ps.primaryPlayer ?? null);
        setActivePlayerAliases(ps.playerAliases ?? []);
      })
      .catch(() => {
        // Non-fatal fallback
      });
  }, []);

  const latestRequestIdRef = useRef(0);
  const nextReviewReqIdRef = useRef(1);
  const activeGameIdRef = useRef<number | null>(null);
  const currentPlyRef = useRef(0);
  useEffect(() => {
    activeGameIdRef.current = activeGameId;
  }, [activeGameId]);
  useEffect(() => {
    if (!importToast) return;
    const t = setTimeout(() => setImportToast(null), 5000);
    return () => clearTimeout(t);
  }, [importToast]);
  const stressStaleLinesRef = useRef(0);
  const stressStaleSnapshotsRef = useRef(0);
  const stressTargetIdRef = useRef<number | null>(null);
  const stressStartTimeRef = useRef<number>(0);
  const bestMoveByFenRef = useRef<Map<string, string>>(new Map());
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [workspaceBounds, setWorkspaceBounds] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace) return;

    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setWorkspaceBounds((current) =>
        current.width === width && current.height === height
          ? current
          : { width, height }
      );
    });

    observer.observe(workspace);
    return () => observer.disconnect();
  }, [activeTab]);

  useEffect(() => {
    if (workspaceBounds.width > 0 && workspaceBounds.width < 1080) {
      setLibraryOpen(false);
    }
  }, [workspaceBounds.width]);

  const currentNode = useMemo(() => getCurrentNode(tree), [tree]);
  const historyUci = useMemo(
    () => getUciHistoryToNode(tree.root, tree.currentId),
    [tree.root, tree.currentId]
  );
  const currentPly = useMemo(() => getPly(tree.root, tree.currentId), [tree.root, tree.currentId]);
  useEffect(() => {
    currentPlyRef.current = currentPly;
  }, [currentPly]);

  const [liveOpening, setLiveOpening] = useState<{ eco: string; name: string }>({
    eco: '',
    name: 'Unclassified Opening'
  });
  const openingCacheRef = useRef<Map<string, { eco: string; name: string }>>(new Map());
  useEffect(() => {
    const path = getPathToNode(tree.root, tree.currentId);
    const fens = path.slice(0, 33).map((n) => n.fen);
    if (fens.length <= 1) {
      setLiveOpening({ eco: '', name: 'Unclassified Opening' });
      return;
    }
    const cacheKey = fens[fens.length - 1]!;
    const cached = openingCacheRef.current.get(cacheKey);
    if (cached) {
      setLiveOpening(cached);
      return;
    }
    let cancelled = false;
    void window.chessReview
      .detectOpening(fens)
      .then((res) => {
        openingCacheRef.current.set(cacheKey, res);
        if (!cancelled) setLiveOpening(res);
      })
      .catch(() => {
        // Non-fatal fallback
      });
    return () => {
      cancelled = true;
    };
  }, [tree.root, tree.currentId]);

  const boardAnalysisSynced = isAnalysisCurrent(analysis, boardRequestId, historyUci);

  const clearPreviews = useCallback(() => {
    setHoverPreview(null);
    setFollowUpPlayback(null);
  }, []);

  const analyzePosition = useCallback(async (fen: string, moves: string[] = []): Promise<number> => {
    const nextId = latestRequestIdRef.current + 1;
    latestRequestIdRef.current = nextId;
    setBoardRequestId(nextId);
    try {
      const ack = await window.chessReview.analyzePosition({
        requestId: nextId,
        fen,
        moves
      });
      if (!ack.accepted) {
        setAppError(ack.error ?? 'The engine could not start this analysis.');
      } else {
        setAppError(null);
      }
    } catch (err) {
      setAppError(err instanceof Error ? err.message : 'Unable to communicate with the chess engine.');
    }
    return nextId;
  }, []);

  const triggerBoardAnalysis = useCallback(
    (nextTree: MoveTreeState) => {
      const nextMoves = getUciHistoryToNode(nextTree.root, nextTree.currentId);
      void analyzePosition(nextTree.root.fen, nextMoves);
    },
    [analyzePosition]
  );

  const applySavedReviewToBoard = useCallback(
    (review: SavedReviewRecord) => {
      clearPreviews();
      setActiveDrill(null);
      setActiveReview(review);
      setActiveGameId(review.gameId);
      setActiveGame(review.game);
      setSelectedAlternativeLine(null);
      const nextTree = buildMoveTreeFromPositions(review.positions);
      setTree(nextTree);
      triggerBoardAnalysis(nextTree);
    },
    [clearPreviews, triggerBoardAnalysis]
  );

  const refreshLibrary = useCallback(async () => {
    try {
      const gamesList = await window.chessReview.listLibraryGames();
      setLibraryGames(gamesList);
    } catch (err) {
      setAppError(err instanceof Error ? err.message : 'Unable to refresh the local library.');
    }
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
      if (snapshot.error) {
        setAppError(snapshot.error);
      }

      const pv1 = snapshot.lines.find((l) => l.multipv === 1)?.pv[0];
      if (snapshot.error === null && pv1 && snapshot.moves.length === 0) {
        bestMoveByFenRef.current.set(snapshot.fen, pv1);
      }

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

    const unsubReviewProgress = window.chessReview.onReviewProgress((event) => {
      setReviewProgress(event);
      if (event.status === 'error' && event.error) {
        setReviewError(event.error);
        setAppError(event.error);
      }
    });

    const unsubAutoReviewStatus = window.chessReview.onAutoReviewStatus((status) => {
      setAutoReviewStatus(status);
    });

    const unsubReviewComplete = window.chessReview.onReviewComplete((saved, meta) => {
      setReviewRevision((r) => r + 1);
      const isManualCompletion = meta?.origin === 'manual';
      const isViewingGame = saved.gameId === activeGameIdRef.current;

      if (isManualCompletion || (isViewingGame && currentPlyRef.current === 0)) {
        setReviewError(null);
        setAppError(null);
        applySavedReviewToBoard(saved);
      } else if (isViewingGame) {
        // Attach the background review without resetting the move the user is inspecting
        setActiveReview(saved);
        setActiveGame(saved.game);
        setTree((prev) => {
          let next = prev;
          let node: typeof prev.root | undefined = next.root;
          let ply = 0;
          while (node) {
            const pos = saved.positions.find((p) => p.ply === ply);
            if (pos?.classification && node.id !== next.root.id) {
              next = setNodeClassification(next, node.id, pos.classification);
            }
            node = node.children[0];
            ply++;
          }
          return next;
        });
      }

      const newLibraryItem: LibraryGameItem = {
        id: saved.gameId,
        source: saved.game.source,
        sourceId: saved.game.sourceId,
        white: saved.game.white,
        black: saved.game.black,
        result: saved.game.result,
        eco: saved.game.eco,
        opening: saved.game.opening,
        playedAt: saved.game.playedAt,
        latestReviewId: saved.id,
        whiteAcc: saved.whiteAcc,
        blackAcc: saved.blackAcc,
        whiteEloEstimate: saved.summary.white.eloEstimate,
        blackEloEstimate: saved.summary.black.eloEstimate,
        reviewStatus: 'complete',
        reviewDepth: saved.nodes,
        reviewedAt: saved.createdAt,
        reviewError: null,
        sourceGameUrl: saved.game.sourceGameUrl ?? null,
        timeControl: classifyTimeControl(saved.game.pgn)
      };
      setLibraryGames((currentGames) => {
        const existingIndex = currentGames.findIndex((game) => game.id === saved.gameId);
        if (existingIndex < 0) return [newLibraryItem, ...currentGames];

        const nextGames = [...currentGames];
        nextGames[existingIndex] = {
          ...currentGames[existingIndex]!,
          eco: currentGames[existingIndex]!.eco || saved.game.eco,
          opening: currentGames[existingIndex]!.opening || saved.game.opening,
          latestReviewId: saved.id,
          whiteAcc: saved.whiteAcc,
          blackAcc: saved.blackAcc,
          whiteEloEstimate: saved.summary.white.eloEstimate,
          blackEloEstimate: saved.summary.black.eloEstimate,
          reviewStatus: 'complete',
          reviewDepth: saved.nodes,
          reviewedAt: saved.createdAt,
          reviewError: null
        };
        return nextGames;
      });
    });

    void window.chessReview
      .getAutoReviewStatus()
      .then((status) => setAutoReviewStatus(status))
      .catch(() => {
        // non-fatal
      });

    void window.chessReview
      .getDiagnosticsState()
      .then((state) => {
        setDiagnostics(state);
        if (state.status !== 'missing') {
          void analyzePosition(STARTPOS_FEN, []);
        }
      })
      .catch((err: unknown) => {
        setAppError(err instanceof Error ? err.message : 'Unable to read engine status.');
      });

    void window.chessReview
      .getSettings()
      .then((loadedSettings) => {
        setAppSettings(loadedSettings);
        setReviewPreset(loadedSettings.reviewPreset);
      })
      .catch((err: unknown) => {
        setAppError(err instanceof Error ? err.message : 'Unable to load settings.');
      });
    void window.chessReview
      .listLibraryGames()
      .then((games) => setLibraryGames(games))
      .catch((err: unknown) => {
        setAppError(err instanceof Error ? err.message : 'Unable to load the game library.');
      });
    void window.chessReview
      .listReviews()
      .then(async (list) => {
        if (list[0]) {
          const latest = await window.chessReview.loadReview(list[0].id);
          if (latest) {
            applySavedReviewToBoard(latest);
          }
        }
      })
      .catch((err: unknown) => {
        setAppError(err instanceof Error ? err.message : 'Unable to load saved reviews.');
      });

    return () => {
      unsubAnalysis();
      unsubDiag();
      unsubReviewProgress();
      unsubReviewComplete();
      unsubAutoReviewStatus();
    };
  }, [analyzePosition, applySavedReviewToBoard]);

  // Cache live PV1 for the active board FEN so played moves matching PV1 earn a live `best` badge
  useEffect(() => {
    if (!boardAnalysisSynced || !analysis) return;
    const pv1 = analysis.lines.find((l) => l.multipv === 1)?.pv[0];
    if (pv1) {
      bestMoveByFenRef.current.set(currentNode.fen, pv1);
    }
  }, [analysis, boardAnalysisSynced, currentNode.fen]);

  // Animated Show Follow-Up playback timer
  useEffect(() => {
    if (!followUpPlayback) return;
    if (followUpPlayback.stepIndex >= followUpPlayback.frames.length - 1) {
      const doneTimer = setTimeout(() => {
        setFollowUpPlayback(null);
      }, 900);
      return () => clearTimeout(doneTimer);
    }

    const stepTimer = setTimeout(() => {
      setFollowUpPlayback((prev) =>
        prev && prev.stepIndex < prev.frames.length - 1
          ? { ...prev, stepIndex: prev.stepIndex + 1 }
          : null
      );
    }, 650);
    return () => clearTimeout(stepTimer);
  }, [followUpPlayback]);

  // Clear previews whenever active ply changes
  useEffect(() => {
    clearPreviews();
  }, [tree.currentId, clearPreviews]);

  // Compute Coach feedback synced to currentPly
  const { coachFeedback, coachAccuracy } = useMemo<{
    coachFeedback: CoachFeedback;
    coachAccuracy: number | null;
  }>(() => {
    const onMainLine = isMainLineNode(tree.root, currentNode.id);
    const revPosCurr = onMainLine && activeReview ? activeReview.positions[currentPly] : undefined;
    const revPosPrev =
      onMainLine && activeReview && currentPly > 0
        ? activeReview.positions[currentPly - 1]
        : undefined;

    if (revPosCurr && revPosPrev && currentPly > 0) {
      return {
        coachAccuracy: revPosCurr.accuracy,
        coachFeedback: generateCoachFeedback({
          ply: currentPly,
          fenBefore: revPosPrev.fen,
          fenAfter: revPosCurr.fen,
          moveUci: currentNode.uci,
          moveSan: currentNode.san,
          classification: currentNode.classification ?? revPosCurr.classification,
          beforeScore: revPosPrev.bestScore,
          beforeTerminal: revPosPrev.terminal,
          afterScore: revPosCurr.bestScore,
          afterTerminal: revPosCurr.terminal,
          bestPv: revPosPrev.bestPv,
          secondScore: revPosPrev.secondScore,
          afterBestPv: revPosCurr.bestPv
        })
      };
    }

    const parentNode = currentNode.parentId ? findNode(tree.root, currentNode.parentId) : null;
    const liveBestPv = boardAnalysisSynced ? analysis?.lines[0]?.pv ?? [] : [];
    const liveScore = boardAnalysisSynced
      ? analysis?.lines[0]?.score ?? { cp: 0 }
      : revPosCurr?.bestScore ?? { cp: 0 };

    if (!parentNode || currentPly === 0) {
      return {
        coachAccuracy: null,
        coachFeedback: generateCoachFeedback({
          ply: 0,
          fenBefore: currentNode.fen,
          fenAfter: currentNode.fen,
          moveUci: '',
          moveSan: '',
          beforeScore: liveScore,
          afterScore: liveScore,
          bestPv: liveBestPv,
          secondScore: null,
          afterBestPv: liveBestPv
        })
      };
    }

    const cachedBest = bestMoveByFenRef.current.get(parentNode.fen);
    return {
      coachAccuracy: null,
      coachFeedback: generateCoachFeedback({
        ply: currentPly,
        fenBefore: parentNode.fen,
        fenAfter: currentNode.fen,
        moveUci: currentNode.uci,
        moveSan: currentNode.san,
        classification: currentNode.classification,
        beforeScore: liveScore,
        afterScore: liveScore,
        bestPv: cachedBest ? [cachedBest] : [currentNode.uci],
        secondScore: null,
        afterBestPv: liveBestPv
      })
    };
  }, [activeReview, analysis, boardAnalysisSynced, currentNode, currentPly, tree.root]);

  const handleToggleFollowUp = useCallback(() => {
    if (followUpPlayback) {
      setFollowUpPlayback(null);
      return;
    }

    const followUp = coachFeedback.followUp;
    if (!followUp || followUp.movesUci.length === 0) return;

    const chess = new Chess(followUp.startFen);
    const frames: BoardPreviewPayload[] = [];
    for (let i = 0; i < followUp.movesUci.length; i++) {
      const uci = followUp.movesUci[i]!;
      const san = followUp.movesSan[i] ?? uci;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length === 5 ? uci[4] : undefined;
      try {
        chess.move(promotion ? { from, to, promotion } : { from, to });
        frames.push({
          fen: chess.fen(),
          lastMove: { from, to },
          label: `Follow-up (${i + 1}/${followUp.movesUci.length}): ${san}`
        });
      } catch {
        break;
      }
    }

    if (frames.length > 0) {
      setHoverPreview(null);
      setFollowUpPlayback({ frames, stepIndex: 0 });
    }
  }, [coachFeedback.followUp, followUpPlayback]);

  const whiteMistakeTargets = useMemo(
    () => (activeReview ? extractRetryTargets(activeReview, 'w') : []),
    [activeReview]
  );
  const blackMistakeTargets = useMemo(
    () => (activeReview ? extractRetryTargets(activeReview, 'b') : []),
    [activeReview]
  );
  const drillOverlay = useMemo(() => {
    if (!activeDrill || activeDrill.completed) return null;
    const target = activeDrill.targets[activeDrill.index];
    if (!target) return null;
    const hint = getRetryHintDetails(target, activeDrill.hintStage);
    return {
      fen: target.fenBefore,
      hintSquare: hint.pieceSquare,
      hintArrow: hint.arrow
    };
  }, [activeDrill]);

  const handleUpdateSettings = useCallback((next: Partial<AppSettings>) => {
    setAppSettings((prev) => ({ ...prev, ...next }));
    if (next.reviewPreset) {
      setReviewPreset(next.reviewPreset);
    }
    void window.chessReview
      .updateSettings(next)
      .then((persisted) => {
        setAppSettings(persisted);
        setReviewPreset(persisted.reviewPreset);
      })
      .catch((err: unknown) => {
        setAppError(err instanceof Error ? err.message : 'Unable to save settings.');
      });
  }, []);

  const handleStartDrill = useCallback(
    (color: 'w' | 'b') => {
      if (!activeReview) return;
      const targets = extractRetryTargets(activeReview, color);
      if (targets.length === 0) return;
      clearPreviews();
      setOrientation(color === 'w' ? 'white' : 'black');
      setActiveDrill({
        playerColor: color,
        targets,
        index: 0,
        solvedCount: 0,
        hintStage: 0,
        evaluating: false,
        feedback: null,
        completed: false
      });
    },
    [activeReview, clearPreviews]
  );

  const handleRequestDrillHint = useCallback(() => {
    setActiveDrill((prev) => {
      if (!prev || prev.completed || prev.evaluating) return prev;
      const nextStage: 1 | 2 = prev.hintStage === 0 ? 1 : 2;
      return { ...prev, hintStage: nextStage };
    });
  }, []);

  const handleExitDrill = useCallback(() => {
    setActiveDrill(null);
  }, []);

  const handlePlayMove = useCallback(
    (move: { from: string; to: string; promotion?: string }): boolean => {
      if (activeDrill && !activeDrill.completed) {
        if (activeDrill.evaluating) return false;
        const target = activeDrill.targets[activeDrill.index];
        if (!target) return false;
        const drillChess = new Chess(target.fenBefore);
        let played;
        try {
          played = drillChess.move(
            move.promotion
              ? { from: move.from, to: move.to, promotion: move.promotion }
              : { from: move.from, to: move.to }
          );
        } catch {
          return false;
        }
        if (!played) return false;

        const attemptUci = `${move.from}${move.to}${move.promotion ?? ''}`;
        if (drillChess.isCheck()) {
          soundEngine.play('check');
        } else if (played.captured) {
          soundEngine.play('capture');
        } else if (played.san === 'O-O' || played.san === 'O-O-O') {
          soundEngine.play('castle');
        } else if (played.promotion) {
          soundEngine.play('promote');
        } else {
          soundEngine.play('move');
        }

        const currentTargetIdx = activeDrill.index;
        setActiveDrill((prev) => (prev ? { ...prev, evaluating: true, feedback: null } : prev));
        void window.chessReview
          .evaluateDrillMove({
            fenBefore: target.fenBefore,
            attemptUci,
            moverColor: target.moverColor,
            actualMoveUci: target.actualMoveUci,
            actualMoveSan: target.actualMoveSan,
            classification: target.classification,
            beforeScore: target.beforeScore,
            beforeTerminal: target.beforeTerminal,
            bestPv: target.bestPv,
            bestSan: target.bestSan,
            secondScore: target.secondScore
          })
          .then((res) => {
            setActiveDrill((prev) => {
              if (!prev || prev.index !== currentTargetIdx) return prev;
              if (res.accepted) {
                const nextIndex = prev.index + 1;
                const done = nextIndex >= prev.targets.length;
                return {
                  ...prev,
                  index: done ? prev.index : nextIndex,
                  solvedCount: prev.solvedCount + 1,
                  hintStage: 0,
                  evaluating: false,
                  feedback: { accepted: true, message: res.reason },
                  completed: done
                };
              }
              return {
                ...prev,
                evaluating: false,
                feedback: { accepted: false, message: res.reason }
              };
            });
          })
          .catch((err: unknown) => {
            const message = err instanceof Error ? err.message : 'Unable to evaluate this move.';
            setActiveDrill((prev) =>
              prev && prev.index === currentTargetIdx
                ? { ...prev, evaluating: false, feedback: { accepted: false, message } }
                : prev
            );
          });
        return true;
      }

      const parentNode = getCurrentNode(tree);
      const uciAttempt = `${move.from}${move.to}${move.promotion ?? ''}`;
      const knownBest =
        (boardAnalysisSynced ? analysis?.lines.find((l) => l.multipv === 1)?.pv[0] : undefined) ??
        bestMoveByFenRef.current.get(parentNode.fen);

      const badge = knownBest && knownBest === uciAttempt ? 'best' : undefined;
      const result = playMove(tree, move, badge);
      if (!result) return false;

      soundEngine.play(result.sound);
      setTree(result.state);
      triggerBoardAnalysis(result.state);
      return true;
    },
    [activeDrill, analysis, boardAnalysisSynced, tree, triggerBoardAnalysis]
  );

  const handleAddVariationMoves = useCallback(
    (movesUci: string[]) => {
      if (movesUci.length === 0) return;
      clearPreviews();
      let nextTree = tree;
      let lastSound: 'move' | 'capture' | 'check' | 'castle' | 'promote' | 'end' = 'move';

      for (let i = 0; i < movesUci.length; i++) {
        const uci = movesUci[i]!;
        const parentNode = getCurrentNode(nextTree);
        const isFirst = i === 0;
        const knownBest =
          isFirst && boardAnalysisSynced
            ? analysis?.lines.find((l) => l.multipv === 1)?.pv[0]
            : bestMoveByFenRef.current.get(parentNode.fen);
        const badge = knownBest && knownBest === uci ? 'best' : undefined;

        const res = playMove(nextTree, uci, badge);
        if (!res) break;
        nextTree = res.state;
        lastSound = res.sound;
      }

      if (nextTree !== tree) {
        soundEngine.play(lastSound);
        setTree(nextTree);
        triggerBoardAnalysis(nextTree);
      }
    },
    [analysis, boardAnalysisSynced, clearPreviews, tree, triggerBoardAnalysis]
  );

  const handleSelectNode = useCallback(
    (nodeId: string) => {
      const next = goToNode(tree, nodeId);
      if (next !== tree) {
        setTree(next);
        triggerBoardAnalysis(next);
      }
    },
    [tree, triggerBoardAnalysis]
  );

  const handleSelectGraphPly = useCallback(
    (targetPly: number) => {
      let cursor = tree.root;
      for (let i = 0; i < targetPly; i++) {
        const nextChild = cursor.children[0];
        if (!nextChild) break;
        cursor = nextChild;
      }
      handleSelectNode(cursor.id);
    },
    [handleSelectNode, tree.root]
  );

  const handleGoStart = useCallback(() => {
    const next = goToStart(tree);
    if (next !== tree) {
      setTree(next);
      triggerBoardAnalysis(next);
    }
  }, [tree, triggerBoardAnalysis]);

  const handleGoBack = useCallback(() => {
    const next = goBack(tree);
    if (next !== tree) {
      setTree(next);
      triggerBoardAnalysis(next);
    }
  }, [tree, triggerBoardAnalysis]);

  const handleGoForward = useCallback(() => {
    const next = goForward(tree);
    if (next !== tree) {
      setTree(next);
      triggerBoardAnalysis(next);
    }
  }, [tree, triggerBoardAnalysis]);

  const handleGoEnd = useCallback(() => {
    const next = goToEnd(tree);
    if (next !== tree) {
      setTree(next);
      triggerBoardAnalysis(next);
    }
  }, [tree, triggerBoardAnalysis]);

  const handleCycleVariation = useCallback(
    (direction: -1 | 1) => {
      const next = cycleVariation(tree, direction);
      if (next !== tree) {
        setTree(next);
        triggerBoardAnalysis(next);
      }
    },
    [tree, triggerBoardAnalysis]
  );

  const handlePromoteVariation = useCallback(
    (nodeId: string) => {
      const next = promoteVariation(tree, nodeId, false);
      if (next !== tree) {
        setTree(next);
      }
    },
    [tree]
  );

  const handleDeleteVariation = useCallback(
    (nodeId: string) => {
      const next = deleteVariation(tree, nodeId);
      if (next !== tree) {
        const cursorChanged = next.currentId !== tree.currentId;
        setTree(next);
        if (cursorChanged) {
          triggerBoardAnalysis(next);
        }
      }
    },
    [tree, triggerBoardAnalysis]
  );

  const handleResetBoard = useCallback(() => {
    clearPreviews();
    setActiveDrill(null);
    const fresh = createMoveTree(STARTPOS_FEN);
    setActiveReview(null);
    setActiveGameId(null);
    setActiveGame(null);
    setSelectedAlternativeLine(null);
    setTree(fresh);
    triggerBoardAnalysis(fresh);
  }, [clearPreviews, triggerBoardAnalysis]);

  const handleFlip = useCallback(() => {
    setOrientation((prev) => (prev === 'white' ? 'black' : 'white'));
  }, []);

  const handleToggleAutoplay = useCallback(() => {
    setIsAutoplaying((playing) => !playing);
  }, []);

  useEffect(() => {
    if (!isAutoplaying) return;
    if (activeTab !== 'board' || currentNode.children.length === 0) {
      setIsAutoplaying(false);
      return;
    }
    const timer = window.setTimeout(handleGoForward, 700);
    return () => window.clearTimeout(timer);
  }, [activeTab, currentNode.children.length, handleGoForward, isAutoplaying]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const startReviewWithPgn = useCallback(
    async (pgn: string) => {
      setReviewError(null);
      const reqId = nextReviewReqIdRef.current++;
      try {
        const ack = await window.chessReview.startReview({
          reviewRequestId: reqId,
          pgn,
          preset: reviewPreset,
          gameId: activeGameId ?? undefined
        });
        if (!ack.accepted && ack.error) {
          setReviewError(ack.error);
          setAppError(ack.error);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to start the game review.';
        setReviewError(message);
        setAppError(message);
      }
    },
    [activeGameId, reviewPreset]
  );

  const handleReviewBoardMoves = useCallback(() => {
    const pgn = exportMainLineToPgn(
      tree.root,
      activeGame
        ? { white: activeGame.white, black: activeGame.black }
        : undefined
    );
    void startReviewWithPgn(pgn);
  }, [activeGame, startReviewWithPgn, tree.root]);

  const handleCancelReview = useCallback(() => {
    void window.chessReview.cancelReview();
  }, []);

  const handleSelectLibraryGame = useCallback(
    async (gameId: number) => {
      try {
        const loaded = await window.chessReview.loadLibraryGame(gameId);
        if (!loaded) {
          setAppError('This game is no longer available in the library.');
          return;
        }
        if (loaded.latestReview) {
          applySavedReviewToBoard(loaded.latestReview);
        } else {
          clearPreviews();
          setActiveDrill(null);
          setActiveReview(null);
          setSelectedAlternativeLine(null);
          setActiveGameId(loaded.game.id);
          setActiveGame(loaded.game);
          const nextTree = buildMoveTreeFromPgn(loaded.game.pgn);
          setTree(nextTree);
          triggerBoardAnalysis(nextTree);
        }
      } catch (err) {
        setAppError(err instanceof Error ? err.message : 'Unable to load this game.');
      }
    },
    [applySavedReviewToBoard, clearPreviews, triggerBoardAnalysis]
  );

  const handleDeleteLibraryGame = useCallback(
    async (gameId: number) => {
      try {
        const deleted = await window.chessReview.deleteLibraryGame(gameId);
        if (!deleted) {
          setAppError('This game could not be deleted because it is no longer in the library.');
          return;
        }

        if (activeGameId === gameId) {
          clearPreviews();
          setActiveDrill(null);
          setActiveReview(null);
          setActiveGameId(null);
          setActiveGame(null);
          setSelectedAlternativeLine(null);
          const fresh = createMoveTree(STARTPOS_FEN);
          setTree(fresh);
          triggerBoardAnalysis(fresh);
        }
        await refreshLibrary();
      } catch (err) {
        setAppError(err instanceof Error ? err.message : 'Unable to delete this library game.');
      }
    },
    [activeGameId, clearPreviews, refreshLibrary, triggerBoardAnalysis]
  );

  const handleImportComplete = useCallback(
    (result: ImportResult) => {
      void refreshLibrary();
      setReviewRevision((r) => r + 1);
      if (result.kind === 'fen' && result.fen) {
        clearPreviews();
        setActiveReview(null);
        setActiveGameId(null);
        setActiveGame(null);
        setSelectedAlternativeLine(null);
        const nextTree = createMoveTree(result.fen);
        setTree(nextTree);
        triggerBoardAnalysis(nextTree);
        return;
      }

      const parts: string[] = [];
      parts.push(
        `Imported ${result.importedCount} ${result.importedCount === 1 ? 'game' : 'games'}`
      );
      if (result.skippedDuplicateCount > 0) {
        parts.push(
          `Skipped ${result.skippedDuplicateCount} ${result.skippedDuplicateCount === 1 ? 'duplicate' : 'duplicates'}`
        );
      }
      if (result.failedCount > 0) {
        parts.push(`${result.failedCount} failed`);
      }
      setImportToast(parts.join(' • '));

      const firstNewId = result.importedGameIds[0];
      const targetGame =
        (firstNewId !== undefined
          ? result.games.find((g) => g.id === firstNewId)
          : undefined) ?? result.games[0];
      if (targetGame && result.importedCount > 0) {
        void handleSelectLibraryGame(targetGame.id);
      }
    },
    [clearPreviews, handleSelectLibraryGame, refreshLibrary, triggerBoardAnalysis]
  );

  const handleToggleAutoReviewPause = useCallback((paused: boolean) => {
    void window.chessReview.setAutoReviewPaused(paused).then((status) => {
      setAutoReviewStatus(status);
    });
  }, []);

  const handleRetryFailedAutoReviews = useCallback(() => {
    void window.chessReview.retryFailedAutoReviews().then((status) => {
      setAutoReviewStatus(status);
      void refreshLibrary();
    });
  }, [refreshLibrary]);

  const handleOpenGameFromStats = useCallback(
    (gameId: number) => {
      setActiveTab('board');
      void handleSelectLibraryGame(gameId);
    },
    [handleSelectLibraryGame]
  );

  const handleOpenLibraryOpeningFromStats = useCallback((openingQuery: string) => {
    setLibraryFilterJump(openingQuery);
    setLibraryOpen(true);
    setActiveTab('board');
  }, []);

  // Keyboard shortcuts for board navigation; Alt+Up/Down retains variation cycling.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (
        target.isContentEditable ||
        target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')
      ) {
        return;
      }

      if (activeTab !== 'board' || importModalOpen || settingsModalOpen || aboutModalOpen) return;

      if (event.code === 'Space' && target.closest('button, a, [role="button"]')) return;
      if (event.code === 'Space' && event.repeat) return;

      const shortcut = getBoardShortcut(event.key, event.code, event.altKey);
      if (!shortcut) return;
      event.preventDefault();

      switch (shortcut) {
        case 'back':
          handleGoBack();
          break;
        case 'forward':
          handleGoForward();
          break;
        case 'start':
          handleGoStart();
          break;
        case 'end':
          handleGoEnd();
          break;
        case 'previousVariation':
          handleCycleVariation(-1);
          break;
        case 'nextVariation':
          handleCycleVariation(1);
          break;
        case 'autoplay':
          handleToggleAutoplay();
          break;
        case 'flip':
          handleFlip();
          break;
        case 'arrows':
          setShowArrows((visible) => !visible);
          break;
        case 'retry':
          if (activeReview) {
            const color = activeDrill?.playerColor ?? new Chess(currentNode.fen).turn();
            handleStartDrill(color);
          }
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    aboutModalOpen,
    activeDrill,
    activeReview,
    activeTab,
    handleCycleVariation,
    handleFlip,
    handleGoBack,
    handleGoEnd,
    handleGoForward,
    handleGoStart,
    handleStartDrill,
    handleToggleAutoplay,
    importModalOpen,
    currentNode.fen,
    settingsModalOpen
  ]);

  // Also allow setting live best classification on current node if user replays PV1 later
  useEffect(() => {
    if (!currentNode.parentId || currentNode.classification) return;
    const parentNode = findNode(tree.root, currentNode.parentId);
    if (!parentNode) return;
    const knownBest = bestMoveByFenRef.current.get(parentNode.fen);
    if (knownBest && knownBest === currentNode.uci) {
      setTree((prev) => setNodeClassification(prev, currentNode.id, 'best'));
    }
  }, [currentNode.classification, currentNode.id, currentNode.parentId, currentNode.uci, tree.root]);

  // Diagnostics handlers
  const handleAnalyzeDiag = useCallback(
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
    try {
      const state = await window.chessReview.selectEngineBinary();
      setDiagnostics(state);
      if (state.status !== 'missing') setAppError(null);
    } catch (err) {
      setAppError(err instanceof Error ? err.message : 'Unable to select the Stockfish engine.');
    }
  }, []);

  const handleRestartEngine = useCallback(async () => {
    try {
      const state = await window.chessReview.restartEngine();
      setDiagnostics(state);
      if (state.status !== 'error' && state.status !== 'missing') setAppError(null);
    } catch (err) {
      setAppError(err instanceof Error ? err.message : 'Unable to restart the Stockfish engine.');
    }
  }, []);

  const activePreview =
    hoverPreview ?? (followUpPlayback ? followUpPlayback.frames[followUpPlayback.stepIndex] ?? null : null);
  const uiScale =
    workspaceBounds.width > 0 && workspaceBounds.height > 0
      ? Math.max(
          0.85,
          Math.min(1.25, workspaceBounds.width / 1440, workspaceBounds.height / 900)
        )
      : 0.85;
  const isStackedWorkspace = workspaceBounds.width < 880;
  const libraryWidth =
    libraryOpen && workspaceBounds.width >= 1080
      ? Math.max(200, Math.min(340, workspaceBounds.width * 0.17))
      : 0;
  const rightPanelMinWidth = Math.max(340, Math.min(600, workspaceBounds.width * 0.28));
  const outerPadding = 16 * uiScale;
  const gridGap = 12 * uiScale;
  const evalBarWidth = 44 * uiScale;
  const evalBarGap = 6 * uiScale;
  const cardPadding = 26 * uiScale;
  const reservedPanelWidth = isStackedWorkspace ? 0 : rightPanelMinWidth;
  const maxBoardWidth =
    workspaceBounds.width -
    libraryWidth -
    reservedPanelWidth -
    evalBarWidth -
    evalBarGap -
    cardPadding -
    outerPadding -
    gridGap;
  const maxBoardHeight = workspaceBounds.height - RESERVED_BOARD_HEIGHT * uiScale;
  const boardSize = Math.max(
    MIN_BOARD_SIZE,
    Math.min(maxBoardWidth, maxBoardHeight, MAX_BOARD_SIZE)
  );
  const workspaceStyle: CSSProperties & {
    '--ui-scale': number;
    '--board-column-width': string;
    '--right-panel-min-width': string;
  } = {
    '--ui-scale': uiScale,
    '--board-column-width': `${boardSize + (76 * uiScale)}px`,
    '--right-panel-min-width': `${rightPanelMinWidth}px`
  };
  const statusBannerMessage =
    diagnostics.status === 'missing'
      ? 'Stockfish was not found. Select an engine binary to enable live analysis and game reviews.'
      : diagnostics.engineError ?? analysis?.error ?? appError;

  return (
    <div className="app-shell flex h-dvh min-h-0 flex-col overflow-hidden text-zinc-100" style={workspaceStyle}>
      {/* STITCH: Top Command Bar (Hand-Drawn Black-Metal Frame + Extruded Logo) */}
      <div className="shrink-0 px-3.5 pt-3 pb-1">
        <header className="razor-frame">
          <div className="razor-frame-inner flex flex-wrap items-center justify-between gap-4 px-4 py-2">
            <BrandExtrudedLogo />

            <nav
              aria-label="Primary navigation"
              className="flex flex-wrap items-center justify-end gap-1.5"
            >
              <button
                type="button"
                title="Open the analysis board"
                onClick={() => {
                  setActiveTab('board');
                  triggerBoardAnalysis(tree);
                }}
                className={`stitch-nav-btn ${activeTab === 'board' ? 'active' : ''}`}
              >
                Analysis Board
              </button>
              <button
                type="button"
                title="Open local game library"
                onClick={() => setLibraryOpen((o) => !o)}
                className={`stitch-nav-btn ${libraryOpen ? 'active' : ''}`}
              >
                Library
              </button>
              <button
                type="button"
                data-testid="open-stats-btn"
                title="View overall player stats"
                onClick={() => setActiveTab('stats')}
                className={`stitch-nav-btn ${activeTab === 'stats' ? 'active' : ''}`}
              >
                Stats
              </button>
              <button
                type="button"
                data-testid="open-settings-btn"
                title="Configure engine, diagnostics, and appearance preferences"
                onClick={() => setSettingsModalOpen(true)}
                className={`stitch-nav-btn ${settingsModalOpen || activeTab === 'diagnostics' ? 'active' : ''}`}
              >
                Settings
              </button>
              <button
                type="button"
                title="About and open-source licenses"
                onClick={() => setAboutModalOpen(true)}
                className="stitch-nav-btn"
              >
                About
              </button>
            </nav>
          </div>
        </header>
      </div>

      {importToast && (
        <div
          role="status"
          data-testid="import-toast"
          className="fixed right-5 bottom-5 z-50 flex items-center gap-3 border border-cyan-400/50 bg-[#0b1222]/95 px-4 py-2.5 text-xs font-medium text-cyan-100 shadow-[0_0_24px_rgba(0,240,255,0.18)] backdrop-blur-md"
        >
          <span>{importToast}</span>
          <button
            type="button"
            aria-label="Dismiss import message"
            onClick={() => setImportToast(null)}
            className="text-zinc-400 hover:text-zinc-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {statusBannerMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-400/30 bg-amber-950/45 px-5 py-2.5 text-xs text-amber-100"
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
            {statusBannerMessage}
          </span>
          {diagnostics.status === 'missing' ? (
            <button
              type="button"
              onClick={() => void handleSelectBinary()}
              className="rounded-md border border-amber-300/35 bg-amber-400/10 px-2.5 py-1 font-semibold text-amber-100 transition hover:bg-amber-400/20"
            >
              Select Engine
            </button>
          ) : (
            <button
              type="button"
              title="Dismiss status message"
              onClick={() => setAppError(null)}
              className="rounded-md border border-amber-300/25 px-2 py-1 text-amber-100/80 transition hover:text-white"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Main Content */}
      {activeTab === 'board' ? (
        <div ref={workspaceRef} className="review-workspace relative flex min-h-0 flex-1 overflow-hidden">
          <LibrarySidebar
            isOpen={libraryOpen}
            games={libraryGames}
            activeGameId={activeGameId}
            playerName={activePlayerName}
            playerAliases={activePlayerAliases}
            externalFilterQuery={libraryFilterJump}
            onExternalFilterConsumed={() => setLibraryFilterJump('')}
            onClose={() => setLibraryOpen(false)}
            onOpenImport={() => setImportModalOpen(true)}
            onSelectGame={(id) => void handleSelectLibraryGame(id)}
            onDeleteGame={(id) => void handleDeleteLibraryGame(id)}
            deleteDisabled={reviewProgress?.status === 'running'}
          />
          <main
            className="workspace-grid hud-enter min-h-0 min-w-0 flex-1 items-start overflow-y-auto"
          >
            <div className="workspace-column flex min-w-0 flex-col gap-3">
              <ChessBoardPanel
                boardSize={boardSize}
                fen={drillOverlay ? drillOverlay.fen : currentNode.fen}
                historyUci={historyUci}
                currentNode={currentNode}
                preview={activePreview}
                drillOverlay={drillOverlay}
                boardTheme={appSettings.boardTheme}
                pieceStyle={appSettings.pieceStyle}
                analysis={analysis}
                expectedRequestId={boardRequestId}
                orientation={orientation}
                showArrows={showArrows}
                selectedLine={selectedAlternativeLine}
                isAutoplaying={isAutoplaying}
                muted={muted}
                canGoBack={currentNode.parentId !== null}
                canGoForward={currentNode.children.length > 0}
                onPlayMove={handlePlayMove}
                onFlip={handleFlip}
                onToggleAutoplay={handleToggleAutoplay}
                onToggleArrows={() => setShowArrows((s) => !s)}
                onCycleAlternativeLine={() => setSelectedAlternativeLine(cycleAlternativeLine)}
                onToggleMute={handleToggleMute}
                onGoStart={handleGoStart}
                onGoBack={handleGoBack}
                onGoForward={handleGoForward}
                onGoEnd={handleGoEnd}
                onResetBoard={handleResetBoard}
              />

              <EvalGraph
                positions={activeReview?.positions ?? []}
                currentPly={currentPly}
                onSelectPly={handleSelectGraphPly}
              />

              <RetryDrillPanel
                hasReview={activeReview !== null}
                whiteMistakeCount={whiteMistakeTargets.length}
                blackMistakeCount={blackMistakeTargets.length}
                drill={activeDrill}
                onStartDrill={handleStartDrill}
                onRequestHint={handleRequestDrillHint}
                onExitDrill={handleExitDrill}
              />

              <CoachCard
                ply={currentPly}
                classification={currentNode.classification ?? null}
                accuracy={coachAccuracy}
                feedback={coachFeedback}
                isPlayingFollowUp={followUpPlayback !== null}
                followUpStepIndex={followUpPlayback?.stepIndex ?? 0}
                onToggleFollowUp={handleToggleFollowUp}
              />
            </div>

            <div className="workspace-column flex min-h-[420px] min-w-0 flex-col gap-3">
              <ReviewSummary
                liveOpening={liveOpening}
                reviewProgress={reviewProgress}
                reviewError={reviewError}
                activeReview={activeReview}
                hasBoardMoves={tree.root.children.length > 0}
                onReviewBoardMoves={handleReviewBoardMoves}
                onCancelReview={handleCancelReview}
              />

              <TopLinesPanel
                fen={currentNode.fen}
                ply={currentPly}
                requestId={boardRequestId}
                analysis={analysis}
                isSynced={boardAnalysisSynced}
                isReviewRunning={reviewProgress?.status === 'running'}
                isEngineMissing={diagnostics.status === 'missing'}
                onHoverPreview={setHoverPreview}
                onAddVariation={handleAddVariationMoves}
              />

              <div className="min-w-0 flex-1">
                <MoveList
                  root={tree.root}
                  currentId={tree.currentId}
                  onSelectNode={handleSelectNode}
                  onPromoteVariation={handlePromoteVariation}
                  onDeleteVariation={handleDeleteVariation}
                />
              </div>
            </div>
          </main>
        </div>
      ) : activeTab === 'stats' ? (
        <Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center p-10 text-xs text-zinc-400">
              Loading stats…
            </div>
          }
        >
          <StatsView
            autoReviewStatus={autoReviewStatus}
            reviewRevision={reviewRevision}
            onOpenImport={() => setImportModalOpen(true)}
            onOpenGameReview={handleOpenGameFromStats}
            onOpenLibraryOpening={handleOpenLibraryOpeningFromStats}
            onRetryFailed={handleRetryFailedAutoReviews}
          />
        </Suspense>
      ) : (
        <div className="hud-enter flex-1">
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center p-10 text-xs text-zinc-400">
                Loading diagnostics…
              </div>
            }
          >
            <DiagnosticsPanel
              diagnostics={diagnostics}
              analysis={analysis}
              stressResult={stressResult}
              stressRunning={stressRunning}
              onAnalyze={handleAnalyzeDiag}
              onStop={handleStop}
              onRunRapidStress={handleRunRapidStress}
              onRunBadFenRecoveryTest={handleRunBadFenRecoveryTest}
              onRunDbCheck={handleRunDbCheck}
              onSelectBinary={handleSelectBinary}
              onRestartEngine={handleRestartEngine}
            />
          </Suspense>
        </div>
      )}

      {importModalOpen && (
        <Suspense fallback={null}>
          <ImportModal
            onClose={() => setImportModalOpen(false)}
            onImportComplete={handleImportComplete}
          />
        </Suspense>
      )}

      {settingsModalOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            settings={appSettings}
            maxThreads={diagnostics.maxThreads}
            autoReviewStatus={autoReviewStatus}
            onToggleAutoReviewPause={handleToggleAutoReviewPause}
            onRetryFailedAutoReviews={handleRetryFailedAutoReviews}
            onOpenDiagnostics={() => {
              setSettingsModalOpen(false);
              setActiveTab('diagnostics');
            }}
            onUpdate={handleUpdateSettings}
            onClose={() => setSettingsModalOpen(false)}
          />
        </Suspense>
      )}
      {aboutModalOpen && (
        <Suspense fallback={null}>
          <AboutModal onClose={() => setAboutModalOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
