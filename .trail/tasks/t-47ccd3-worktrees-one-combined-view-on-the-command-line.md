---
id: t-47ccd3
title: Worktrees: one combined view on the command line
status: todo
created: 2026-12-28T15:46:34.581Z
updated: 2026-12-28T15:46:34.582Z
milestone: m-10e297
needs: [t-dfbf36]
---

- Find worktrees with `git worktree list --porcelain` and read `.trail/` in each.
- Show each task's branch, commits ahead and behind, and uncommitted changes.
- When worktrees disagree on a task, show both versions. Never pick one silently.
- Never delete a worktree. Only say when one looks safe to remove.
