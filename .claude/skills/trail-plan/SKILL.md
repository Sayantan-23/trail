---
name: trail-plan
description: Turn a goal into trail milestones and tasks, or report where the project stands. Use for "plan this", "what's next", "where are we", or when a request is too big for one task in a repo with a .trail folder.
---

# Plan with trail

**Where things stand:** run `trail list` and answer from it. Suggest one next task: one
already `doing` first, then one that waits for nothing. Change nothing.

**A new plan:**

1. Read the project's instructions, `trail list --all`, the decisions in
   `.trail/decisions/`, and the code the goal touches.
2. Ask only what those cannot answer and what would change the plan.
3. Show the plan in chat: one milestone, and tasks that can each be finished and
   checked on their own. For each task give its result, the tasks it needs first and
   the files it will probably touch.
4. Wait for a yes. Then create it, needed tasks first:
   - `trail new milestone "<outcome>"`
   - `trail new task "<result>" milestone=<id> needs=<id>,<id> files=<path>,<path>`
5. Write how to tell it is done in each task's body. Run `trail check` and show
   `trail list`.

Be honest in `needs` and `files`: they decide which tasks can safely run in parallel.
Planning ends there. Start building only when asked.
