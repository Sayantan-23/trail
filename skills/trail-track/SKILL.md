---
name: trail-track
description: Keep the project's .trail/ record true while working. Use before starting any feature, fix or other change in a repo with a .trail folder, when finishing or getting stuck on it, and when choosing between real alternatives.
---

# Track work with trail

The record must still make sense if this session ends right now.

1. Run `trail list`. If a step already covers the work, use it. Otherwise run
   `trail new step "<what will be true when it is done>" goal=<goal> name=<short-name>`.
2. Run `trail set <name> status=doing` before the first edit.
3. Write what the next session would need in the body of the step file, below the
   header: what done means, what you found, what is left.
4. When stuck on something outside the step, run
   `trail set <name> status=blocked reason="<what it waits for>"`.
5. Run the project's checks and note in the body what ran and the result. Run
   `trail set <name> status=done` only once the work is committed, or when the user
   explicitly says to mark it done. If a check failed or was skipped, say so and
   leave the step open.
6. For a choice someone may question later, run `trail new choice "<the choice>" goal=<goal>`
   and write the reason and the rejected options in its body.

Change header fields with `trail set`, edit bodies directly, and finish with
`trail check`. Never delete a record: use `status=dropped`. Questions and one-line
fixes need no step. Run `trail` for all commands and fields.
