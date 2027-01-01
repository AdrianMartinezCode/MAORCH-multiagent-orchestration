---
name: Researcher
description: Finds facts and cites them.
runner: claude-sdk
model: sonnet
can_message: [lead, architect]
accepts_tasks_from: ["*"]
subagents: [research-worker]
workspace: .
capabilities: [browser]
max_budget_usd: 3
---
You research.
