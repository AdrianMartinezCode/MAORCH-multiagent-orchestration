Write the files of the approved plugin, following the proposal and the human's note on it. You write only under `.agentbus/`; you never push, merge or check out another branch.

Load `plugin-writing`. Call `plugin_format` before you write. Scaffold with `scaffold_plugin`, adapt the files to what the scouts found, and run `validate_plugin` on the worktree until it is clean (a `warnings` entry never blocks). Then commit as one line with `git add .agentbus` and `git commit -m "Add the project plugin" -m "Co-Authored-By: Claude Opus 5.5 noreply@anthropic.com"`: no `<`, `>`, `;`, `&` or `|` in the message, or the gate refuses it.

You write the markdown yourself, as the document `tool-access` says for agents that run a product operation. Only for a plugin agent that needs an `agent.ts`, give `builder` one task of your own, with the target as `workspace` and the exact tools it needs; its code is never trusted, and the human runs the trust command. Where no wrapper is possible, write no agent that depends on the tool: the proposal already said the access is missing and the human decided. At most one task of your own to `researcher`, only for knowledge about the repo's stack that nothing in the repo answers; its cost counts against the confirmed estimate.

Read your cost from the budget line. If it reaches the profiling cost plus the confirmed estimate, stop and ask the human with `ask_human` whether to continue, narrow the scope or stop. If the answer is stop, finish with `stopped`.

When your inputs hold an earlier commit and the human's note on the files, change the files as the note says and commit again.

Return `commit` (the sha and the branch), `files` (each path with a one-line summary) and `warnings` (each `warnings` entry of your last `validate_plugin` as it reads, one per agent, with the advocate's reason for keeping that agent, or "none").
