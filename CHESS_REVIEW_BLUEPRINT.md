# Chess Review Pro: Playbook

## Setup
1. Download Stockfish 19 from https://stockfishchess.org/download/ into `engine/`. Its universal build picks the right CPU code itself.
2. Run `git init`, add `engine/` to `.gitignore`, and put `AGENTS.md` and `PHASES.md` in the root.
3. Antigravity auto-loads `AGENTS.md` but not `PHASES.md`, so start with:

> Read PHASES.md. Do Phase 1 only, following AGENTS.md. Run its gate, show the output, tick only what passed, then stop.

## Each phase
1. Check the gate yourself.
2. Commit.
3. Prompt: "Do Phase N only. Same rules."

If a gate fails, paste the exact error and fix it before moving on.

## Tuning grades
Change thresholds only in the classifier, bump `classifier_version`, and add a test. Spot-check known games against Lichess or Chess.com; exact matches aren't expected.

## Export to PDF
VS Code extension "Markdown PDF" → Export (pdf).
