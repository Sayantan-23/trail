---
title: Keep the git check as well as trail done
status: accepted
created: 2026-12-28T18:09:54.510Z
updated: 2026-12-28T18:09:54.510Z
---

`trail done` only helps when someone runs it. The check also finds steps left open after
their work was committed, commits without a step, and closed steps whose commit was undone.
It only reports and never changes anything.
Rejected: dropping the check because `trail done` exists.
