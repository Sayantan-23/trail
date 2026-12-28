---
title: Runs: parallel agents in waves, with merging, checks and resume
status: blocked
created: 2026-12-28T15:46:34.618Z
updated: 2026-12-28T17:41:31.652Z
needs: [worktree-view]
reason: on hold until it is redesigned
---

- Group tasks into waves using `needs`. Tasks whose `files` overlap never share a wave.
- Show the plan and wait for approval. Default to 3 agents at a time.
- One agent, worktree and branch per task.
- Merge branches one at a time and run the project's checks after each. Stop on failure.
- Save progress to `.trail/runs/` at every step so a new session can resume.
- Add a `trail-run` skill.
- Test on a throwaway repo first: merge conflict, failed check, crash halfway through.
