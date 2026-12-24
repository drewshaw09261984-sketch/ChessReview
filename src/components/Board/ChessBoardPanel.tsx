import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Chess, type Square } from 'chess.js';
import { Chessboard, type ChessboardOptions } from 'react-chessboard';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play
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
  type AnalysisSnapshot,
  type BoardThemeId,
  type MoveNode,
  type PieceStyleId
} from '../../../shared/types';
import { EvalBar } from './EvalBar';
import { MoveBadge } from './MoveBadge';
import { PromotionModal, type PromotionPiece } from './PromotionModal';
import { usePieceSet } from '../../assets/pieceSets';

function isLightSquare(square: string): boolean {
  const file = square.charCodeAt(0) - 97;
  const rank = Number.parseInt(square[1] ?? '1', 10) - 1;
  return (file + rank) % 2 === 1;
}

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

  const themeColors = BOARD_THEMES[boardTheme];
  const pieceSet = usePieceSet(pieceStyle);
  const customPieces = pieceSet?.renderers;

  const squareStyles = useMemo(() => {
    const styles: Record<string, CSSProperties> = {};

    if (lastMoveSquares) {
      styles[lastMoveSquares.from] = {
        backgroundColor: isLightSquare(lastMoveSquares.from)
          ? themeColors.lastMoveLight
          : themeColors.lastMoveDark
      };
      styles[lastMoveSquares.to] = {
        backgroundColor: isLightSquare(lastMoveSquares.to)
          ? themeColors.lastMoveLight
          : themeColors.lastMoveDark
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
  }, [chess, drillOverlay?.hintSquare, lastMoveSquares, legalTargetsByFrom, selectedSquare, themeColors.lastMoveDark, themeColors.lastMoveLight]);

  const squareRenderer = useCallback<NonNullable<ChessboardOptions['squareRenderer']>>(
    ({ square, children }) => {
      const style = squareStyles[square];
      const hasBadge = destinationBadge?.square === square;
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
          <div className="relative z-[1] h-full w-full">{children}</div>
          {hasBadge && destinationBadge ? (
            <MoveBadge
              key={`${square}-${destinationBadge.classification}`}
              classification={destinationBadge.classification}
            />
          ) : null}
        </div>
      );
    },
    [destinationBadge, squareStyles]
  );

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
      pieces: customPieces,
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
        color: themeColors.coordLight,
        fontWeight: 700,
        fontSize: 'calc(10px * var(--ui-scale))'
      },
      darkSquareNotationStyle: {
        color: themeColors.coordDark,
        fontWeight: 700,
        fontSize: 'calc(10px * var(--ui-scale))'
      },
      onPieceDrop: handlePieceDrop,
      onSquareClick: handleSquareClick
    }),
    [
      boardArrows,
      customPieces,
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
      {/* STITCH: Hand-Drawn Black-Metal Board Frame */}
      <div className="razor-frame w-fit">
        <div className="razor-frame-inner p-3">
          {preview && (
            <div className="mb-2 flex items-center justify-center px-1 text-[10px] font-semibold tracking-widest text-cyan-300/80 uppercase">
              <div className="flex items-center gap-2">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan-400 shadow-[0_0_6px_#00f0ff]" />
                <span>PREVIEW // {preview.label}</span>
              </div>
            </div>
          )}

          {/* EvalBar + Flat 2D Chessboard */}
          <div className="flex w-fit min-w-0 items-stretch justify-start gap-3">
            <div className="w-5 shrink-0">
              <EvalBar evalState={evalState} orientation={orientation} />
            </div>

            <div
              style={{ width: boardSize, maxWidth: '100%' }}
              className={`chessboard-wrap aspect-square min-w-0 bg-[#060911] ${pieceFilterClass}`}
            >
              <div className="h-full w-full overflow-hidden">
                <Chessboard options={boardOptions} />
              </div>
              {pendingPromotion && (
                <PromotionModal
                  color={pendingPromotion.color}
                  pieceStyle={pieceStyle}
                  onSelect={handleSelectPromotion}
                  onCancel={() => setPendingPromotion(null)}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* STITCH: Hand-Drawn Black-Metal Tactical Controls Deck */}
      <div className="razor-frame w-full">
        <div className="razor-frame-inner stitch-ctrl-deck flex flex-col gap-2">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div className="justify-self-start whitespace-nowrap font-mono text-[10px] font-semibold text-zinc-400">
              {currentNode.san ? (
                <>
                  MOVE <span className="font-bold text-cyan-300">{currentNode.san}</span>
                </>
              ) : (
                <>
                  MOVE <span className="font-bold text-zinc-300">Start</span>
                </>
              )}
            </div>

            <div className="flex items-center justify-center gap-1.5">
              <button
                type="button"
                title="Start (Home)"
                disabled={!canGoBack}
                onClick={onGoStart}
                className="stitch-ctrl-btn"
              >
                <ChevronFirst className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Previous move (Left Arrow)"
                disabled={!canGoBack}
                onClick={onGoBack}
                className="stitch-ctrl-btn"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Play or pause autoplay (Space)"
                aria-label={isAutoplaying ? 'Pause autoplay' : 'Play autoplay'}
                aria-pressed={isAutoplaying}
                disabled={!isAutoplaying && !canGoForward}
                onClick={onToggleAutoplay}
                className={`stitch-ctrl-btn ${isAutoplaying ? 'active' : ''}`}
              >
                {isAutoplaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                title="Next move (Right Arrow)"
                disabled={!canGoForward}
                onClick={onGoForward}
                className="stitch-ctrl-btn"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="End of line (End)"
                disabled={!canGoForward}
                onClick={onGoEnd}
                className="stitch-ctrl-btn"
              >
                <ChevronLast className="h-3.5 w-3.5" />
              </button>
            </div>

            <div
              role="group"
              aria-label="Board arrow legend"
              className="flex items-center justify-self-end gap-2.5 font-mono text-[10px] font-semibold"
            >
              <span className="text-emerald-400">• Best</span>
              <span className="text-sky-400">• Played</span>
            </div>
          </div>

          <div className="grid grid-cols-5 gap-1.5">
            <button
              type="button"
              data-testid="cycle-analysis-line"
              title="Cycle through engine lines 2–5"
              aria-label={
                selectedLine === null
                  ? 'Show alternative line: Off'
                  : `Show alternative line ${selectedLine}`
              }
              aria-pressed={selectedLine !== null}
              onClick={onCycleAlternativeLine}
              className={`stitch-ctrl-btn ${selectedLine !== null ? 'active' : ''}`}
            >
              {selectedLine === null ? 'Lines: Off' : `Line #${selectedLine}`}
            </button>
            <button
              type="button"
              title="Flip board (F)"
              onClick={onFlip}
              className={`stitch-ctrl-btn ${orientation === 'black' ? 'active' : ''}`}
            >
              Flip
            </button>
            <button
              type="button"
              title="Toggle engine arrows"
              aria-pressed={showArrows}
              onClick={onToggleArrows}
              className={`stitch-ctrl-btn ${showArrows ? 'active' : ''}`}
            >
              Arrows
            </button>
            <button
              type="button"
              title={muted ? 'Unmute sounds' : 'Mute sounds'}
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
              className={`stitch-ctrl-btn ${!muted ? 'active' : ''}`}
            >
              {muted ? 'Muted' : 'Audio'}
            </button>
            <button
              type="button"
              title="Reset to starting position"
              onClick={onResetBoard}
              className="stitch-ctrl-btn"
            >
              Reset
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
