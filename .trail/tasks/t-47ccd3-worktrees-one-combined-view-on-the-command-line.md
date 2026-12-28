---
id: t-47ccd3
title: Worktrees: one combined view on the command line
status: done
created: 2026-12-28T15:46:34.581Z
updated: 2026-12-28T16:05:12.458Z
milestone: m-10e297
needs: [t-dfbf36]
---

- Find worktrees with `git worktree list --porcelain` and read `.trail/` in each.
- Show each task's branch, commits ahead and behind, and uncommitted changes.
- When worktrees disagree on a task, show both versions. Never pick one silently.
- Never delete a worktree. Only say when one looks safe to remove.

Built as `trail worktrees [--all]`; git reading is in `src/worktrees.ts`.

- Ahead and behind compare with whatever the main worktree has checked out.
- "Safe to remove" means: not the main worktree, not locked, nothing uncommitted and no
  commits the main worktree lacks. It mentions ignored files, which would be lost too.
- A difference in `updated` alone is not a disagreement. Only tasks are compared, not
  milestones or decisions.
- `npm test`: 7 of 7 pass, including a throwaway repo with diverged, idle, locked and
  missing worktrees.
