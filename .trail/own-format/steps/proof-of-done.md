---
title: trail done closes a step only with proof
status: todo
created: 2026-12-28T17:41:31.454Z
updated: 2026-12-28T17:41:31.454Z
needs: [list-choices]
files: [src/cli.ts, src/store.ts]
---

- The check named in the step must pass, and its choices must be named or "none".
- The work must be committed first. The commit is recorded in the step.
- Skip the commit rule only when the user explicitly says to mark it done.
- Changes under `.trail/` do not count as uncommitted work: closing the step makes one.
