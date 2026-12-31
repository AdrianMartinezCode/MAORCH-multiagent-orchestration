---
name: Builder
eval_profile: coder
description: Implements a change on its own branch.
runner: claude-sdk
model: sonnet
workspace: .
workspaces: ["~"]
kind: instantiated
subagents: [test-writer]
accepts_tasks_from: ["*"]
max_budget_usd: 6
max_concurrent_tasks: 2
can_message: []
bash:
  - git status
  - git diff
  - git push
  - pnpm test
---
You build.
