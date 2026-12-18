# Third-party acknowledgements

Chessin is an offline-first desktop application. Network access is only used when the user explicitly imports games from Chess.com or Lichess.

## Chess engine

Stockfish 19 is distributed as a separate engine binary under the GNU General Public License, version 3. The complete license is shipped in `engine/Copying.txt` and displayed from the About dialog. The corresponding source is available at <https://github.com/official-stockfish/Stockfish>.

## Opening data

Opening names and ECO entries in `src/data/openings.json` are derived from `lichess-org/chess-openings`, dedicated to the public domain under CC0 1.0 Universal: <https://github.com/lichess-org/chess-openings>.

## UI libraries and assets

- `react-chessboard` is MIT-licensed and renders the flat, top-down board and piece graphics.
- `lucide-react` is ISC-licensed and supplies interface icons.
- The board themes and piece effects are styled in this application. No third-party avatars, sounds, or copied chess-site artwork are bundled.

## Code signing

Phase 7 builds remain unsigned; no signing certificate or publisher identity is configured. Code signing is deferred until a distribution identity is selected and must be revisited before public release. The unsigned Windows NSIS installer is written to `release/Chessin Setup 0.1.0.exe`.
