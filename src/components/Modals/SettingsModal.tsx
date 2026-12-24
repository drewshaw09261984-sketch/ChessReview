import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { Chessboard, type ChessboardOptions } from 'react-chessboard';
import { Activity, RotateCcw, Sliders, X } from 'lucide-react';
import {
  APP_THEME_IDS,
  APP_THEMES,
  BOARD_THEMES,
  DEFAULT_APPEARANCE_SETTINGS,
  type AppSettings,
  type AutoReviewQueueStatus,
  type BoardThemeId,
  type PieceStyleId,
  type ReviewPreset
} from '../../../shared/types';
import { usePieceSet, usePieceSetPreviews } from '../../assets/pieceSets';
import { AutoReviewIndicator } from '../Layout/AutoReviewIndicator';

interface SettingsModalProps {
  settings: AppSettings;
  maxThreads?: number;
  autoReviewStatus: AutoReviewQueueStatus | null;
  onToggleAutoReviewPause: (paused: boolean) => void;
  onRetryFailedAutoReviews: () => void;
  onOpenDiagnostics: () => void;
  onUpdate: (next: Partial<AppSettings>) => void;
  onClose: () => void;
}

const HASH_OPTIONS = [16, 32, 64, 128, 256, 512, 1024];
const PREVIEW_FEN = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';

const PIECE_OPTIONS: Array<{
  id: PieceStyleId;
  label: string;
  desc: string;
  vectorGlyphs?: string[];
}> = [
  {
    id: 'classic',
    label: 'Classic',
    desc: 'Clean flat 2D vector pieces',
    vectorGlyphs: ['♔', '♕', '♘', '♚', '♛', '♞']
  },
  {
    id: 'tactical_cyan',
    label: 'Tactical Cyan',
    desc: 'Subtle HUD edge glow',
    vectorGlyphs: ['♔', '♕', '♘', '♚', '♛', '♞']
  },
  {
    id: 'high_contrast',
    label: 'High Contrast',
    desc: 'Crisp high-contrast contour',
    vectorGlyphs: ['♔', '♕', '♘', '♚', '♛', '♞']
  },
  { id: 'blingin', label: 'Blingin', desc: 'Jeweled luxury piece set' },
  { id: 'catholic', label: 'Catholic', desc: 'Ornate cathedral piece set' },
  { id: 'ceramics', label: 'Ceramics', desc: 'Glazed ceramic piece set' },
  { id: 'cyber', label: 'Cyber', desc: 'Futuristic metallic cyber set' },
  { id: 'draco', label: 'Draco', desc: 'Dragon-inspired stylized set' },
  { id: 'filagree', label: 'Filagree', desc: 'Intricate filigree metalwork set' },
  { id: 'geared', label: 'Geared', desc: 'Mechanical clockwork gear set' },
  { id: 'glitchy', label: 'Glitchy', desc: 'Digital distortion glitch set' },
  { id: 'majesty', label: 'Majesty', desc: 'Royal regal sculpted set' },
  { id: 'origami', label: 'Origami', desc: 'Folded paper origami set' },
  { id: 'pixeled', label: 'Pixeled', desc: 'Retro pixel art piece set' },
  { id: 'poly', label: 'Poly', desc: 'Faceted low-poly sculpted set' },
  { id: 'seashore', label: 'Seashore', desc: 'Coastal ocean-themed set' },
  { id: 'play_doh', label: 'Play-Doh!', desc: 'Sculpted modeling clay piece set' },
  { id: 'spiked', label: 'Spiked', desc: 'Sharp spiked armor piece set' },
  { id: 'steam', label: 'Steam', desc: 'Industrial steampunk piece set' },
  { id: 'stenciled', label: 'Stenciled', desc: 'Clean stenciled silhouette set' },
  { id: 'toy_story', label: 'Toy Story', desc: 'Playful chunky toy piece set' }
];

export function SettingsModal({
  settings,
  maxThreads = 16,
  autoReviewStatus,
  onToggleAutoReviewPause,
  onRetryFailedAutoReviews,
  onOpenDiagnostics,
  onUpdate,
  onClose
}: SettingsModalProps) {
  const themeColors = BOARD_THEMES[settings.boardTheme];
  const customPieces = usePieceSet(settings.pieceStyle)?.renderers;
  const pieceSetPreviews = usePieceSetPreviews();
  const pieceFilterClass =
    settings.pieceStyle === 'tactical_cyan'
      ? '[&_svg]:drop-shadow-[0_0_4px_rgba(0,240,255,0.45)]'
      : settings.pieceStyle === 'high_contrast'
        ? '[&_svg]:contrast-125 [&_svg]:drop-shadow-[0_2px_3px_rgba(0,0,0,0.85)]'
        : '';

  const previewBoardOptions = useMemo<ChessboardOptions>(
    () => ({
      id: 'settings-live-preview',
      position: PREVIEW_FEN,
      pieces: customPieces,
      allowDragging: false,
      allowDrawingArrows: false,
      showNotation: true,
      showAnimations: false,
      boardStyle: {
        borderRadius: '4px',
        boxShadow: 'inset 0 0 0 1px var(--app-border)'
      },
      lightSquareStyle: { backgroundColor: themeColors.light },
      darkSquareStyle: { backgroundColor: themeColors.dark },
      squareStyles: {
        f1: { backgroundColor: themeColors.lastMoveLight },
        c4: { backgroundColor: themeColors.lastMoveDark }
      },
      lightSquareNotationStyle: {
        color: themeColors.coordLight,
        fontWeight: 700,
        fontSize: '8px'
      },
      darkSquareNotationStyle: {
        color: themeColors.coordDark,
        fontWeight: 700,
        fontSize: '8px'
      }
    }),
    [customPieces, themeColors]
  );

  const handleResetAppearance = () => {
    onUpdate({
      boardTheme: DEFAULT_APPEARANCE_SETTINGS.boardTheme,
      pieceStyle: DEFAULT_APPEARANCE_SETTINGS.pieceStyle,
      appTheme: DEFAULT_APPEARANCE_SETTINGS.appTheme
    });
  };

  return (
    <div
      data-testid="settings-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#060911]/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.14 }}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-cyan-400/35 bg-[#0b1222]/95 p-5 shadow-[0_0_40px_rgba(0,240,255,0.18)]"
      >
        <div className="mb-4 grid shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b border-cyan-400/20 pb-3">
          <button
            type="button"
            data-testid="reset-appearance-btn"
            onClick={handleResetAppearance}
            className="col-start-1 inline-flex w-fit items-center gap-1.5 rounded-lg border border-white/15 bg-[#060911]/80 px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:border-cyan-400/50 hover:text-cyan-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Appearance to Default
          </button>
          <div className="col-start-2 flex items-center gap-2">
            <Sliders className="h-4 w-4 text-cyan-300" />
            <h2 className="text-sm font-bold tracking-wider text-cyan-200 uppercase">
              Engine &amp; Appearance Settings
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            className="col-start-3 justify-self-end rounded-lg border border-white/10 bg-[#060911]/80 p-1.5 text-zinc-400 hover:border-cyan-400/40 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto pr-1 text-xs lg:grid-cols-[1fr_240px]">
          <div className="space-y-4">
            {/* App Color Theme */}
            <div className="rounded-xl border border-white/10 bg-[#060911]/80 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-semibold text-zinc-200">App Color Theme</span>
                <span className="text-[10px] text-zinc-400">
                  {APP_THEMES[settings.appTheme].name}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {APP_THEME_IDS.map((id) => {
                  const theme = APP_THEMES[id];
                  const active = settings.appTheme === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      data-testid={`app-theme-${id}`}
                      onClick={() => onUpdate({ appTheme: id })}
                      className="flex flex-col gap-1.5 rounded-lg border p-2 text-left transition"
                      style={{
                        backgroundColor: theme.surface,
                        borderColor: active ? theme.accent : theme.border,
                        boxShadow: active ? `0 0 0 1px ${theme.accent}, 0 0 14px ${theme.accentGlow}` : 'none'
                      }}
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: theme.accent }}
                        />
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: theme.accentSecondary }}
                        />
                      </div>
                      <div className="truncate text-[11px] font-semibold" style={{ color: theme.text }}>
                        {theme.name}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Piece Sets (scrollable grid) */}
            <div className="rounded-xl border border-white/10 bg-[#060911]/80 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-semibold text-zinc-200">Piece Set ({PIECE_OPTIONS.length})</span>
                <span className="text-[10px] text-zinc-400">
                  {PIECE_OPTIONS.find((p) => p.id === settings.pieceStyle)?.label}
                </span>
              </div>
              <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
                {PIECE_OPTIONS.map((opt) => {
                  const active = settings.pieceStyle === opt.id;
                  const previews = pieceSetPreviews[opt.id];
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`pieces-${opt.id}`}
                      onClick={() => onUpdate({ pieceStyle: opt.id })}
                      className="flex flex-col gap-1.5 rounded-lg border p-2 text-left transition"
                      style={{
                        backgroundColor: active ? 'color-mix(in srgb, var(--app-accent) 14%, var(--app-surface))' : 'var(--app-surface)',
                        borderColor: active ? 'var(--app-accent)' : 'var(--app-border)'
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-zinc-100">{opt.label}</span>
                      </div>
                      <div className="flex items-center gap-1 rounded bg-black/25 px-1.5 py-1">
                        {previews
                          ? previews.map((src, idx) => (
                              <img
                                key={idx}
                                src={src}
                                alt=""
                                draggable={false}
                                className="h-5 w-5 select-none object-contain"
                              />
                            ))
                          : opt.vectorGlyphs?.map((glyph, idx) => (
                              <span
                                key={idx}
                                className={`inline-flex h-5 w-5 items-center justify-center text-base leading-none ${
                                  idx < 3 ? 'text-zinc-100' : 'text-zinc-400'
                                }`}
                              >
                                {glyph}
                              </span>
                            ))}
                      </div>
                      <div className="text-[10px] text-zinc-400">{opt.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Board Theme (scrollable swatch grid) */}
            <div className="rounded-xl border border-white/10 bg-[#060911]/80 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-semibold text-zinc-200">
                  Board Theme ({Object.keys(BOARD_THEMES).length})
                </span>
                <span className="text-[10px] text-zinc-400">{themeColors.name}</span>
              </div>
              <div className="grid max-h-56 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((themeId) => {
                  const theme = BOARD_THEMES[themeId];
                  const active = settings.boardTheme === themeId;
                  return (
                    <button
                      key={themeId}
                      type="button"
                      data-testid={`theme-${themeId}`}
                      onClick={() => onUpdate({ boardTheme: themeId })}
                      className="flex items-center gap-2 rounded-lg border p-2 text-left transition"
                      style={{
                        backgroundColor: active ? 'color-mix(in srgb, var(--app-accent) 14%, var(--app-surface))' : 'var(--app-surface)',
                        borderColor: active ? 'var(--app-accent)' : 'var(--app-border)',
                        boxShadow: active ? '0 0 0 1px var(--app-accent)' : 'none'
                      }}
                    >
                      <div className="grid h-7 w-7 shrink-0 grid-cols-2 overflow-hidden rounded border border-white/20">
                        <span style={{ backgroundColor: theme.light }} />
                        <span style={{ backgroundColor: theme.dark }} />
                        <span style={{ backgroundColor: theme.dark }} />
                        <span style={{ backgroundColor: theme.light }} />
                      </div>
                      <span className="truncate text-[11px] font-medium text-zinc-200">
                        {theme.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Threads, Hash & Review Preset */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-white/10 bg-[#060911]/80 p-3">
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="font-medium text-zinc-300" htmlFor="settings-threads">
                    Engine Threads
                  </label>
                  <span className="font-mono font-bold text-cyan-300">{settings.threads}</span>
                </div>
                <input
                  id="settings-threads"
                  data-testid="settings-threads-input"
                  type="range"
                  min={1}
                  max={Math.max(1, maxThreads)}
                  value={Math.min(settings.threads, Math.max(1, maxThreads))}
                  onChange={(e) => onUpdate({ threads: Number(e.target.value) })}
                  className="w-full"
                  style={{ accentColor: 'var(--app-accent)' }}
                />
              </div>

              <div className="rounded-xl border border-white/10 bg-[#060911]/80 p-3">
                <label className="mb-1.5 block font-medium text-zinc-300" htmlFor="settings-hash">
                  Live Hash (MB)
                </label>
                <select
                  id="settings-hash"
                  data-testid="settings-hash-select"
                  value={settings.hashMb}
                  onChange={(e) => onUpdate({ hashMb: Number(e.target.value) })}
                  className="w-full rounded-lg border border-cyan-400/25 bg-[#0b1222] px-2.5 py-1.5 font-mono text-xs text-zinc-100 focus:border-cyan-400 focus:outline-none"
                >
                  {HASH_OPTIONS.map((mb) => (
                    <option key={mb} value={mb}>
                      {mb} MB
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#060911]/80 p-3">
                <div className="mb-1.5 font-medium text-zinc-300">Review Preset</div>
                <div className="grid grid-cols-3 gap-1">
                  {(['fast', 'standard', 'deep'] as ReviewPreset[]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onUpdate({ reviewPreset: preset })}
                      className={`rounded-lg border px-1.5 py-1 text-[11px] font-semibold capitalize transition ${
                        settings.reviewPreset === preset
                          ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                          : 'border-white/10 bg-[#0b1222] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Background Review Queue & Diagnostics */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-zinc-200">Auto-Review Progress &amp; Tools</span>
                <button
                  type="button"
                  data-testid="settings-open-diagnostics-btn"
                  onClick={onOpenDiagnostics}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-[#0b1222] px-2.5 py-1 text-[11px] font-semibold text-cyan-200 transition hover:border-cyan-300 hover:bg-cyan-500/15"
                >
                  <Activity className="h-3.5 w-3.5" />
                  Open Diagnostics
                </button>
              </div>
              <AutoReviewIndicator
                status={autoReviewStatus}
                onTogglePause={onToggleAutoReviewPause}
                onRetryFailed={onRetryFailedAutoReviews}
              />
            </div>
          </div>

          {/* Live Preview Board */}
          <div className="flex flex-col gap-2">
            <div className="rounded-xl border border-white/10 bg-[#060911]/80 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-semibold text-zinc-200">Live Preview</span>
                <span className="font-mono text-[10px] text-cyan-300">
                  {APP_THEMES[settings.appTheme].name}
                </span>
              </div>
              <div
                data-testid="settings-live-preview"
                className={`aspect-square w-full overflow-hidden rounded border border-cyan-400/30 ${pieceFilterClass}`}
              >
                <Chessboard options={previewBoardOptions} />
              </div>
              <div className="mt-2 space-y-0.5 text-[10px] text-zinc-400">
                <div>
                  Board: <span className="text-zinc-200">{themeColors.name}</span>
                </div>
                <div>
                  Pieces:{' '}
                  <span className="text-zinc-200">
                    {PIECE_OPTIONS.find((p) => p.id === settings.pieceStyle)?.label}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
