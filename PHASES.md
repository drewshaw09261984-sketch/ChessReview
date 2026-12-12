# PHASES.md: roadmap and checklist

Build in order. Rules and formulas live in `AGENTS.md`.

## 1. Shell, engine, packaging
- [x] Electron + Vite + React + TS strict + Tailwind + Vitest; secure preload bridge
- [x] UCI process and parser, tested against recorded Stockfish output
- [x] Binary discovery; diagnostics view with live Top 5
- [x] electron-builder installer: `engine/` in `extraResources`, `better-sqlite3` rebuilt for Electron

**Gate:** the *installed* app streams 5 lines and opens a test DB; 50 rapid position changes cause no hang or stale lines; a bad FEN shows an error and analysis still works.

## 2. Board
- [x] Move tree: branch, promote, delete (tested)
- [x] Board: drag/click, promotion, flip (F), arrow keys; arrows (green best, blue played, amber/red 2–5); badge on destination square, top right
- [x] Animated eval bar (`+2.1` / `M4`); two-column move list with collapsible variations
- [x] Sounds (move, capture, check, castle, promote, end) and mute

**Gate:** play, branch, flip and navigate a 3-deep variation with bar and arrows in sync.

## 3. Review and persistence
- [x] Math and classifier as pure functions
- [x] Review pool with progress and cancel: Fast 250k / Standard 1M / Deep 4M nodes (benchmark, then tune)
- [x] Database and migrations; save every review
- [x] Summary: accuracy, Elo estimate, label counts, phase accuracy; opening banner

**Gate:** tests prove: allowing mate in a lost position = blunder; mating queen sacrifice from an equal position = brilliant; unpunished blunder = miss; 2.g4 in 1.f3 e5 2.g4 is not book. Same PGN twice gives identical grades. Reviews survive restart.

## 4. Analysis panels
- [x] Top 5: eval, SAN, depth/nodes; hover previews without editing the tree; click adds a variation
- [x] Eval graph with blunder markers and click-to-jump
- [x] Coach card with animated "Show Follow-Up"

**Gate:** board, bar, graph, lines and coach always show the same ply.

## 5. Import and library
- [x] PGN/FEN paste with clear validation errors
- [x] Chess.com (monthly archives) and Lichess (recent games) by username
- [x] Sidebar: filter by player/opening; accuracy and Elo badges

**Gate:** import from both; re-import makes no duplicates; offline shows a clear error.

## 6. Training and settings
- [x] Retry Mistakes (inaccuracy, mistake, miss, blunder for one player); accept any move with Δ ≤2.5; hint piece, then arrow
- [x] Settings: threads, hash, review preset, board theme (Tournament Green, Walnut, Slate Blue, Midnight), pieces

**Gate:** finish a drill; changing threads/hash during analysis doesn't crash.

## 7. Release
- [x] Shortcuts: ←/→ ply, ↑ start / ↓ end, Space autoplay, F flip, R retry, E arrows; Alt+↑/↓ variation (disabled in text fields and dialogs)
- [x] Error boundary; visible missing-engine banner with engine selection dialog
- [x] `THIRD_PARTY.md` (engine, assets, openings); code signing deferred until a publisher identity is selected

**Gate (pending installer build):** installs and reviews a game on a clean machine with networking off.
