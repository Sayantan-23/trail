---
name: trail-plan
description: Turn an outcome into a trail goal and steps, or report where the project stands. Use for "plan this", "what's next", "where are we", or when a request is too big for one step in a repo with a .trail folder.
---

# Plan with trail

**Where things stand:** run `trail list` and answer from it. Suggest one next step: one
already `doing` first, then one that waits for nothing. Change nothing.

**A new plan:**

1. Read the project's instructions, `trail list --all`, `.trail/project.md`, the
   choices in `.trail/choices/` and `.trail/<goal>/choices/`, and the code the goal touches.
2. Ask only what those cannot answer and what would change the plan.
3. Show the plan in chat: one goal, and steps that can each be finished and
   checked on their own. For each step give its result, the steps it needs first and
   the files it will probably touch.
4. Wait for a yes. Then create it, needed steps first:
   - `trail new goal "<outcome>" name=<short-name>`
     then fill in Outcome and Not included in its `goal.md`
   - `trail new step "<result>" goal=<goal> name=<short-name> needs=<step>,<step> files=<path>,<path>`
5. Write how to tell it is done in each step's body. Run `trail check` and show
   `trail list`.

Be honest in `needs` and `files`: they decide which steps can safely run in parallel.
Planning ends there. Start building only when asked.
