import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Chess, type Square } from 'chess.js';
import { Chessboard, type ChessboardOptions } from 'react-chessboard';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  FlipVertical2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX
} from 'lucide-react';
import {
  computeBoardArrows,
  computeDestinationBadge,
  computeEvalBarState,
  computeLastMoveSquares,
  type AlternativeLineSelection
} from '../../../shared/boardSync';
import {
  BOARD_THEMES,
  MOVE_CLASS_META,
  type AnalysisSnapshot,
  type BoardThemeId,
  type MoveClass,
  type MoveNode,
  type PieceStyleId
} from '../../../shared/types';
import { EvalBar } from './EvalBar';
import { MoveBadge } from './MoveBadge';
import { PromotionModal, type PromotionPiece } from './PromotionModal';

interface PendingPromotion {
  from: string;
  to: string;
  color: 'w' | 'b';
}

interface ChessBoardPanelProps {
  boardSize: number;
  fen: string;
  historyUci: string[];
  currentNode: MoveNode;
  preview?: { fen: string; lastMove: { from: string; to: string }; label: string } | null;
  drillOverlay?: {
    fen: string;
    hintSquare: string | null;
    hintArrow: { from: string; to: string } | null;
  } | null;
  boardTheme?: BoardThemeId;
  pieceStyle?: PieceStyleId;
  analysis: AnalysisSnapshot | null;
  expectedRequestId: number;
  orientation: 'white' | 'black';
  showArrows: boolean;
  selectedLine: AlternativeLineSelection;
  isAutoplaying: boolean;
  muted: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  onPlayMove: (move: { from: string; to: string; promotion?: string }) => boolean;
  onFlip: () => void;
  onToggleAutoplay: () => void;
  onToggleArrows: () => void;
  onToggleMute: () => void;
  onCycleAlternativeLine: () => void;
  onGoStart: () => void;
  onGoBack: () => void;
  onGoForward: () => void;
  onGoEnd: () => void;
  onResetBoard: () => void;
}

const HALO_CLASSES = new Set<MoveClass>([
  'tricky',
  'brilliant',
  'great',
  'miss',
  'blunder',
  'mistake',
  'inaccuracy'
]);

export function ChessBoardPanel({
  boardSize,
  fen,
  historyUci,
  currentNode,
  preview = null,
  drillOverlay = null,
  boardTheme = 'slate_blue',
  pieceStyle = 'classic',
  analysis,
  expectedRequestId,
  orientation,
  showArrows,
  selectedLine,
  isAutoplaying,
  muted,
  canGoBack,
  canGoForward,
  onPlayMove,
  onFlip,
  onToggleAutoplay,
  onToggleArrows,
  onToggleMute,
  onCycleAlternativeLine,
  onGoStart,
  onGoBack,
  onGoForward,
  onGoEnd,
  onResetBoard
}: ChessBoardPanelProps) {
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);

  useEffect(() => {
    setSelectedSquare(null);
    setPendingPromotion(null);
  }, [fen]);

  const displayFen = preview ? preview.fen : drillOverlay ? drillOverlay.fen : fen;
  const chess = useMemo(() => new Chess(displayFen), [displayFen]);

  const legalTargetsByFrom = useMemo(() => {
    const map = new Map<string, Array<{ to: string; isCapture: boolean; isPromotion: boolean }>>();
    for (const m of chess.moves({ verbose: true })) {
      const list = map.get(m.from) ?? [];
      list.push({
        to: m.to,
        isCapture: m.isCapture(),
        isPromotion: Boolean(m.promotion)
      });
      map.set(m.from, list);
    }
    return map;
  }, [chess]);

  const arrows = useMemo(
    () =>
      computeBoardArrows({
        currentNode,
        analysis,
        expectedRequestId,
        expectedMoves: historyUci,
        showArrows,
        selectedLine
      }),
    [currentNode, analysis, expectedRequestId, historyUci, showArrows, selectedLine]
  );

  const evalState = useMemo(
    () =>
      computeEvalBarState({
        analysis,
        expectedRequestId,
        expectedMoves: historyUci
      }),
    [analysis, expectedRequestId, historyUci]
  );

  const destinationBadge = useMemo(
    () => (preview || drillOverlay ? null : computeDestinationBadge(currentNode)),
    [currentNode, drillOverlay, preview]
  );
  const haloColor =
    destinationBadge && HALO_CLASSES.has(destinationBadge.classification)
      ? MOVE_CLASS_META[destinationBadge.classification].bgColor
      : null;
  const lastMoveSquares = useMemo(
    () => (preview ? preview.lastMove : drillOverlay ? null : computeLastMoveSquares(currentNode)),
    [currentNode, drillOverlay, preview]
  );

  const tryMoveOrPromptPromotion = useCallback(
    (from: string, to: string): boolean => {
      const targets = legalTargetsByFrom.get(from);
      if (!targets) return false;
      const matching = targets.filter((t) => t.to === to);
      if (matching.length === 0) return false;

      if (matching.some((t) => t.isPromotion)) {
        setPendingPromotion({ from, to, color: chess.turn() });
        setSelectedSquare(null);
        return false;
      }

      const ok = onPlayMove({ from, to });
      if (ok) {
        setSelectedSquare(null);
      }
      return ok;
    },
    [chess, legalTargetsByFrom, onPlayMove]
  );

  const handlePieceDrop = useCallback<NonNullable<ChessboardOptions['onPieceDrop']>>(
    ({ sourceSquare, targetSquare }) => {
      if (!targetSquare || sourceSquare === targetSquare) return false;
      return tryMoveOrPromptPromotion(sourceSquare, targetSquare);
    },
    [tryMoveOrPromptPromotion]
  );

  const handleSquareClick = useCallback<NonNullable<ChessboardOptions['onSquareClick']>>(
    ({ square }) => {
      if (selectedSquare && selectedSquare !== square) {
        const moved = tryMoveOrPromptPromotion(selectedSquare, square);
        if (moved || pendingPromotion) return;
      }

      if (selectedSquare === square) {
        setSelectedSquare(null);
        return;
      }

      const piece = chess.get(square as Square);
      if (piece && piece.color === chess.turn() && (legalTargetsByFrom.get(square)?.length ?? 0) > 0) {
        setSelectedSquare(square);
      } else {
        setSelectedSquare(null);
      }
    },
    [chess, legalTargetsByFrom, pendingPromotion, selectedSquare, tryMoveOrPromptPromotion]
  );

  const squareStyles = useMemo(() => {
    const styles: Record<string, CSSProperties> = {};

    if (lastMoveSquares) {
      styles[lastMoveSquares.from] = {
        backgroundColor: 'rgba(0, 240, 255, 0.16)'
      };
      styles[lastMoveSquares.to] = {
        backgroundColor: 'rgba(0, 240, 255, 0.24)'
      };
    }

    if (chess.inCheck()) {
      const kingSq = chess.findPiece({ type: 'k', color: chess.turn() })[0];
      if (kingSq) {
        styles[kingSq] = {
          ...styles[kingSq],
          background:
            'radial-gradient(circle, rgba(239,68,68,0.85) 0%, rgba(239,68,68,0.35) 58%, transparent 74%)'
        };
      }
    }

    if (drillOverlay?.hintSquare) {
      styles[drillOverlay.hintSquare] = {
        ...styles[drillOverlay.hintSquare],
        backgroundColor: 'rgba(245, 158, 11, 0.35)',
        boxShadow: 'inset 0 0 0 3px rgba(245, 158, 11, 0.9)'
      };
    }

    if (selectedSquare) {
      styles[selectedSquare] = {
        ...styles[selectedSquare],
        backgroundColor: 'rgba(0, 240, 255, 0.32)',
        boxShadow: 'inset 0 0 0 2px rgba(0, 240, 255, 0.7)'
      };

      const targets = legalTargetsByFrom.get(selectedSquare) ?? [];
      for (const t of targets) {
        styles[t.to] = {
          ...styles[t.to],
          background: t.isCapture
            ? 'radial-gradient(circle, transparent 58%, rgba(0, 240, 255, 0.72) 62%, transparent 72%)'
            : 'radial-gradient(circle, rgba(0, 240, 255, 0.72) 21%, transparent 25%)'
        };
      }
    }

    return styles;
  }, [chess, drillOverlay?.hintSquare, lastMoveSquares, legalTargetsByFrom, selectedSquare]);

  const squareRenderer = useCallback<NonNullable<ChessboardOptions['squareRenderer']>>(
    ({ square, children }) => {
      const style = squareStyles[square];
      const hasBadge = destinationBadge?.square === square;
      const hasHalo = hasBadge && haloColor !== null;
      return (
        <div
          data-square-id={square}
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            ...style
          }}
        >
          {hasHalo && haloColor ? (
            <span
              data-testid={`square-halo-${destinationBadge.classification}`}
              data-halo-square={square}
              aria-hidden="true"
              className="pointer-events-none absolute inset-[8%] z-0 rounded-full"
              style={{
                background: `radial-gradient(circle, color-mix(in srgb, ${haloColor} 68%, transparent) 0%, color-mix(in srgb, ${haloColor} 38%, transparent) 52%, transparent 78%)`,
                filter: `drop-shadow(0 0 7px color-mix(in srgb, ${haloColor} 78%, transparent))`
              }}
            />
          ) : null}
          <div className="relative z-[1] h-full w-full">{children}</div>
          {hasBadge && destinationBadge ? (
            <MoveBadge classification={destinationBadge.classification} />
          ) : null}
        </div>
      );
    },
    [destinationBadge, haloColor, squareStyles]
  );

  const themeColors = BOARD_THEMES[boardTheme];
  const pieceFilterClass =
    pieceStyle === 'tactical_cyan'
      ? '[&_svg]:drop-shadow-[0_0_4px_rgba(0,240,255,0.45)]'
      : pieceStyle === 'high_contrast'
        ? '[&_svg]:contrast-125 [&_svg]:drop-shadow-[0_2px_3px_rgba(0,0,0,0.85)]'
        : '';

  const boardArrows = useMemo(() => {
    if (preview) return [];
    if (drillOverlay) {
      return drillOverlay.hintArrow
        ? [
            {
              startSquare: drillOverlay.hintArrow.from,
              endSquare: drillOverlay.hintArrow.to,
              color: 'rgba(34, 197, 94, 0.92)',
              role: 'hint'
            }
          ]
        : [];
    }
    return arrows.map((a) => ({
      startSquare: a.startSquare,
      endSquare: a.endSquare,
      color: a.color,
      role: a.role
    }));
  }, [arrows, drillOverlay, preview]);

  const boardOptions = useMemo<ChessboardOptions>(
    () => ({
      id: 'tactical-board',
      position: displayFen,
      boardOrientation: orientation,
      showNotation: true,
      animationDurationInMs: 160,
      showAnimations: true,
      allowDragging: !preview,
      allowDrawingArrows: true,
      clearArrowsOnPositionChange: false,
      arrows: boardArrows,
      squareStyles,
      squareRenderer,
      boardStyle: {
        borderRadius: '6px',
        boxShadow: 'inset 0 0 0 1px rgba(0, 240, 255, 0.35)'
      },
      lightSquareStyle: {
        backgroundColor: themeColors.light
      },
      darkSquareStyle: {
        backgroundColor: themeColors.dark
      },
      dropSquareStyle: {
        boxShadow: 'inset 0 0 0 3px rgba(0, 240, 255, 0.85)'
      },
      lightSquareNotationStyle: {
        color: themeColors.lightNotation,
        fontWeight: 700,
        fontSize: 'calc(10px * var(--ui-scale))'
      },
      darkSquareNotationStyle: {
        color: themeColors.darkNotation,
        fontWeight: 700,
        fontSize: 'calc(10px * var(--ui-scale))'
      },
      onPieceDrop: handlePieceDrop,
      onSquareClick: handleSquareClick
    }),
    [
      boardArrows,
      displayFen,
      handlePieceDrop,
      handleSquareClick,
      orientation,
      preview,
      squareRenderer,
      squareStyles,
      themeColors
    ]
  );

  const handleSelectPromotion = useCallback(
    (piece: PromotionPiece) => {
      if (!pendingPromotion) return;
      onPlayMove({
        from: pendingPromotion.from,
        to: pendingPromotion.to,
        promotion: piece
      });
      setPendingPromotion(null);
    },
    [onPlayMove, pendingPromotion]
  );

  return (
    <div
      data-testid="board-hud"
      data-board-fen={displayFen}
      data-preview-active={preview ? 'true' : 'false'}
      data-board-orientation={orientation}
      data-arrow-count={boardArrows.length}
      data-arrow-roles={boardArrows.map((a) => `${a.role}:${a.startSquare}->${a.endSquare}`).join(',')}
      data-drill-hint-square={drillOverlay?.hintSquare ?? ''}
      data-drill-hint-arrow={
        drillOverlay?.hintArrow ? `${drillOverlay.hintArrow.from}->${drillOverlay.hintArrow.to}` : ''
      }
      data-badge-square={destinationBadge?.square ?? ''}
      data-badge-class={destinationBadge?.classification ?? ''}
      className="flex w-fit max-w-full flex-col gap-3"
    >
      {/* Mechanical-arm / beveled-glass outer tactical clamp */}
      <div className="relative w-fit rounded-2xl border border-cyan-400/30 bg-[#0b1222]/85 p-3 shadow-[0_0_32px_rgba(0,240,255,0.1)] backdrop-blur-md">
        {/* Articulated corner clamps */}
        <span className="pointer-events-none absolute top-1.5 left-1.5 h-3 w-3 rounded-tl border-t-2 border-l-2 border-cyan-400" />
        <span className="pointer-events-none absolute top-1.5 right-1.5 h-3 w-3 rounded-tr border-t-2 border-r-2 border-cyan-400" />
        <span className="pointer-events-none absolute bottom-1.5 left-1.5 h-3 w-3 rounded-bl border-b-2 border-l-2 border-cyan-400" />
        <span className="pointer-events-none absolute right-1.5 bottom-1.5 h-3 w-3 rounded-br border-r-2 border-b-2 border-cyan-400" />

        {/* Metallic side arm indicators */}
        <div className="mb-2 flex items-center justify-center px-1 text-[10px] font-semibold tracking-widest text-cyan-300/80 uppercase">
          <div className="flex items-center gap-2">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan-400 shadow-[0_0_6px_#00f0ff]" />
            <span>{preview ? `PREVIEW // ${preview.label}` : 'TACTICAL GRID // FLAT-2D'}</span>
          </div>
        </div>

        {/* EvalBar + Flat 2D Chessboard */}
        <div className="flex w-fit min-w-0 items-stretch justify-start gap-1.5">
          <div className="w-11 shrink-0">
            <EvalBar evalState={evalState} orientation={orientation} />
          </div>

          <div
            style={{ width: boardSize, maxWidth: '100%' }}
            className={`relative aspect-square min-w-0 overflow-hidden rounded-lg border border-cyan-500/35 bg-[#060911] p-1 ${pieceFilterClass}`}
          >
            <Chessboard options={boardOptions} />
            {pendingPromotion && (
              <PromotionModal
                color={pendingPromotion.color}
                onSelect={handleSelectPromotion}
                onCancel={() => setPendingPromotion(null)}
              />
            )}
          </div>
        </div>

        {/* Arrow legend */}
        <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2 px-1 text-[11px] text-zinc-400">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Best
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-sky-400" />
              Played
            </span>
          </div>
        </div>
      </div>

      {/* Tactical Transport Bar */}
      <div className="flex w-full flex-wrap items-center justify-center gap-2 rounded-xl border border-cyan-400/25 bg-[#0b1222]/85 px-2 py-2 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <button
            type="button"
            title="Start (Home)"
            disabled={!canGoBack}
            onClick={onGoStart}
            className="rounded-lg border border-white/10 bg-[#060911]/80 p-2.5 text-zinc-200 transition hover:border-cyan-400/50 hover:text-cyan-300 disabled:opacity-35 max-[420px]:p-1.5"
          >
            <ChevronFirst className="h-5 w-5" />
          </button>
          <button
            type="button"
            title="Previous move (Left Arrow)"
            disabled={!canGoBack}
            onClick={onGoBack}
            className="rounded-lg border border-white/10 bg-[#060911]/80 p-2.5 text-zinc-200 transition hover:border-cyan-400/50 hover:text-cyan-300 disabled:opacity-35 max-[420px]:p-1.5"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            title="Play or pause autoplay (Space)"
            aria-label={isAutoplaying ? 'Pause autoplay' : 'Play autoplay'}
            aria-pressed={isAutoplaying}
            disabled={!isAutoplaying && !canGoForward}
            onClick={onToggleAutoplay}
            className="rounded-lg border border-cyan-400/30 bg-[#060911]/80 p-1 text-cyan-200 transition hover:border-cyan-300 hover:bg-cyan-500/10 disabled:opacity-35"
          >
            {isAutoplaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            title="Next move (Right Arrow)"
            disabled={!canGoForward}
            onClick={onGoForward}
            className="rounded-lg border border-white/10 bg-[#060911]/80 p-2.5 text-zinc-200 transition hover:border-cyan-400/50 hover:text-cyan-300 disabled:opacity-35 max-[420px]:p-1.5"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          <button
            type="button"
            title="End of line (End)"
            disabled={!canGoForward}
            onClick={onGoEnd}
            className="rounded-lg border border-white/10 bg-[#060911]/80 p-2.5 text-zinc-200 transition hover:border-cyan-400/50 hover:text-cyan-300 disabled:opacity-35 max-[420px]:p-1.5"
          >
            <ChevronLast className="h-5 w-5" />
          </button>
          <button
            type="button"
            data-testid="cycle-analysis-line"
            title="Cycle through engine lines 2–5"
            aria-label={selectedLine === null ? 'Show alternative line: Off' : `Show alternative line ${selectedLine}`}
            aria-pressed={selectedLine !== null}
            onClick={onCycleAlternativeLine}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
              selectedLine !== null
                ? 'border-amber-400/45 bg-amber-500/15 text-amber-200'
                : 'border-white/10 bg-[#060911]/80 text-zinc-400 hover:border-amber-400/40 hover:text-amber-200'
            }`}
          >
            <Crosshair className="h-4 w-4" />
            {selectedLine === null ? 'Lines: Off' : `Line #${selectedLine}`}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <button
            type="button"
            title="Flip board (F)"
            onClick={onFlip}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/25 bg-[#060911]/80 px-2.5 py-1.5 text-xs font-medium text-cyan-200 transition hover:border-cyan-300 hover:bg-cyan-500/10"
          >
            <FlipVertical2 className="h-4 w-4 shrink-0" />
            Flip
          </button>
          <button
            type="button"
            title="Toggle engine arrows"
            aria-pressed={showArrows}
            onClick={onToggleArrows}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              showArrows
                ? 'border-cyan-400/45 bg-cyan-500/15 text-cyan-200'
                : 'border-white/10 bg-[#060911]/80 text-zinc-400'
            }`}
          >
            <Crosshair className="h-4 w-4 shrink-0" />
            Arrows
          </button>
          <button
            type="button"
            title={muted ? 'Unmute sounds' : 'Mute sounds'}
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              muted
                ? 'border-rose-400/35 bg-rose-950/40 text-rose-200'
                : 'border-cyan-400/25 bg-[#060911]/80 text-cyan-200 hover:border-cyan-300'
            }`}
          >
            {muted ? (
              <VolumeX className="h-4 w-4 shrink-0" />
            ) : (
              <Volume2 className="h-4 w-4 shrink-0" />
            )}
            {muted ? 'Muted' : 'Audio'}
          </button>
          <button
            type="button"
            title="Reset to starting position"
            onClick={onResetBoard}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#060911]/80 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-amber-400/40 hover:text-amber-200"
          >
            <RotateCcw className="h-4 w-4 shrink-0" />
            Reset
          </button>
        </div>
      </div>
    </div>
  );
}
