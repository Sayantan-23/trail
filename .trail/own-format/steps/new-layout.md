---
title: Every command uses the new layout and readable names
status: doing
created: 2026-12-28T17:41:31.337Z
updated: 2026-12-28T17:41:31.767Z
files: [src/store.ts, src/cli.ts, src/worktrees.ts, tests/trail.test.ts]
---

Layout: `project.md`, `choices/`, and `<goal>/` holding `goal.md`, `steps/` and `choices/`.
The file name is the id. Move trail's own records over with a one-off script.

Built and tested, not committed yet. Close this step after the commit.

- Commands: `trail new goal|step|choice`, `trail set <name>`; `goal=` moves a step or choice.
- Names are unique across the whole project, so `needs` works between goals.
- All 7 old records and the 8 new ones moved over with their notes.
- The old layout is not read any more. No other project used it.
- `npm test`: 9 of 9 pass.
