# Ideas for later

Not planned or approved yet. Each one needs its own plan before any work starts.

## Give commands from the dashboard

Work on a project from the dashboard as well as from the terminal:

- Start work on a goal or a step with a button.
- Ask about the record, such as "why did I make this choice?"
- Continue the project's current Claude session. The dashboard and the terminal show the
  same conversation, and a message sent from either one appears in both.

What it must do:

- Each project shows its live sessions, for example as "Active sessions".
- Opening one shows the whole conversation so far: every message and every response.
- There is one session. A message is sent once, from either side, and gets one response.
  Both sides show that same message and response, never a second copy.
- If a test shows this cannot work, stop and find another approach.

Preferred start: run `claude` as usual, with no separate `trail start` command.

To settle when planning:

- What happens when both sides send a message at once?
- Who approves permission prompts, and where?
- A page that can run commands needs a login and must accept only local connections.
- The current dashboard task says read-only. This idea would change that.

Found in the Claude Code docs on 2026-12-28, not tested yet:

- A Claude Code mod can submit a prompt into the session it runs in
  (`$.prompt.submit`, with `asUser: true`), so an open terminal session can be driven from
  outside. The mod must be loaded in that session.
- Do not resume one session in two processes. Both write to one transcript, and messages
  can go missing.
- Remote Control already keeps a terminal and claude.ai/code in sync, but only with
  Claude's own apps, and it stores the transcript on Anthropic's servers.
- Build a small test first: send a message each way, and answer a permission prompt.
- Hooks cover the terminal-to-dashboard side: `UserPromptSubmit`, `MessageDisplay` (text as
  it streams), `PostToolUse` and `Stop`. `PermissionRequest` can allow or deny a request.
- Hooks are weak for sending: `asyncRewake` can wake Claude, but the text arrives as a
  system reminder, not as a user message. Use the mod for that side.
- The Agent SDK's `getSessionMessages()` reads earlier messages. Do not parse the saved
  session file directly: its format can change in any release.
- A message sent from the dashboard also comes back through the hooks. Match the two so it
  is shown once.
