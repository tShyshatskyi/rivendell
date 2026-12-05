# Rivendell

A visual AI tutor on a whiteboard. Your own coding agent (Claude Code for now) teaches you in short loops: it explains with graphs, diagrams and formulas on the board, you solve tasks by hand with a pen, press **Check**, and it reads your handwriting and marks your work.

## Requirements
- Node.js 20+
- Claude Code installed and logged in (`claude` works in a terminal). Usage counts against your own Claude plan.

## Run
```
npm install
npm run build
npm start          # opens http://127.0.0.1:4646
```
Dev mode with hot reload: `npm run dev`. Tests: `npm test`.

Lessons are stored in `~/Rivendell` (override with `RIVENDELL_HOME`).

## Status
Phase 1 (board + agent + lesson loop) is implemented; the live end-to-end check is still pending (see `docs/superpowers/plans`).
