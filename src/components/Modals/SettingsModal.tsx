import { motion } from 'framer-motion';
import { Sliders, X } from 'lucide-react';
import {
  BOARD_THEMES,
  type AppSettings,
  type BoardThemeId,
  type PieceStyleId,
  type ReviewPreset
} from '../../../shared/types';

interface SettingsModalProps {
  settings: AppSettings;
  onUpdate: (next: Partial<AppSettings>) => void;
  onClose: () => void;
}

const HASH_OPTIONS = [16, 32, 64, 128, 256, 512, 1024];
const PIECE_OPTIONS: Array<{ id: PieceStyleId; label: string; desc: string }> = [
  { id: 'classic', label: 'Classic', desc: 'Clean flat 2D vector pieces' },
  { id: 'tactical_cyan', label: 'Tactical Cyan', desc: 'Subtle cyan HUD edge glow' },
  { id: 'high_contrast', label: 'High Contrast', desc: 'Crisp high-contrast contour' }
];

export function SettingsModal({ settings, onUpdate, onClose }: SettingsModalProps) {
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
        className="w-full max-w-lg rounded-2xl border border-cyan-400/35 bg-[#0b1222]/95 p-5 shadow-[0_0_40px_rgba(0,240,255,0.18)]"
      >
        <div className="mb-4 grid grid-cols-[1fr_auto_1fr] items-center border-b border-cyan-400/20 pb-3">
          <div className="col-start-2 flex items-center gap-2">
            <Sliders className="h-4 w-4 text-cyan-300" />
            <h2 className="text-sm font-bold tracking-wider text-cyan-200 uppercase">
              Engine &amp; Board Settings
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

        <div className="space-y-4 text-xs">
          {/* Threads & Hash */}
          <div className="grid gap-3 sm:grid-cols-2">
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
                max={16}
                value={settings.threads}
                onChange={(e) => onUpdate({ threads: Number(e.target.value) })}
                className="w-full accent-cyan-400"
              />
              <div className="mt-1 text-[10px] text-zinc-500">
                Drives live engine threads &amp; review worker count
              </div>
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
          </div>

          {/* Review Preset */}
          <div className="rounded-xl border border-white/10 bg-[#060911]/80 p-3">
            <div className="mb-2 font-medium text-zinc-300">Default Review Preset</div>
            <div className="grid grid-cols-3 gap-2">
              {(['fast', 'standard', 'deep'] as ReviewPreset[]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onUpdate({ reviewPreset: preset })}
                  className={`rounded-lg border px-2.5 py-1.5 font-semibold capitalize transition ${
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

          {/* Board Theme */}
          <div className="rounded-xl border border-white/10 bg-[#060911]/80 p-3">
            <div className="mb-2 font-medium text-zinc-300">Board Theme</div>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((themeId) => {
                const theme = BOARD_THEMES[themeId];
                const active = settings.boardTheme === themeId;
                return (
                  <button
                    key={themeId}
                    type="button"
                    data-testid={`theme-${themeId}`}
                    onClick={() => onUpdate({ boardTheme: themeId })}
                    className={`flex items-center gap-2.5 rounded-lg border p-2 text-left transition ${
                      active
                        ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-100'
                        : 'border-white/10 bg-[#0b1222] text-zinc-300 hover:border-cyan-400/35'
                    }`}
                  >
                    <div className="grid h-6 w-6 shrink-0 grid-cols-2 overflow-hidden rounded border border-white/20">
                      <span style={{ backgroundColor: theme.light }} />
                      <span style={{ backgroundColor: theme.dark }} />
                      <span style={{ backgroundColor: theme.dark }} />
                      <span style={{ backgroundColor: theme.light }} />
                    </div>
                    <span className="truncate font-medium">{theme.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Piece Style */}
          <div className="rounded-xl border border-white/10 bg-[#060911]/80 p-3">
            <div className="mb-2 font-medium text-zinc-300">Pieces</div>
            <div className="grid grid-cols-3 gap-2">
              {PIECE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`pieces-${opt.id}`}
                  onClick={() => onUpdate({ pieceStyle: opt.id })}
                  className={`rounded-lg border p-2 text-left transition ${
                    settings.pieceStyle === opt.id
                      ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-100'
                      : 'border-white/10 bg-[#0b1222] text-zinc-300 hover:border-cyan-400/35'
                  }`}
                >
                  <div className="font-semibold">{opt.label}</div>
                  <div className="mt-0.5 text-[10px] text-zinc-400">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
