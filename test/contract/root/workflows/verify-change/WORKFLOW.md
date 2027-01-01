---
name: verify-change
description: Builds a change and checks it until it passes.
kind: verification-loop
max_iterations: 3
on_exhausted: escalate
budget_usd: 8
---
Fill `criteria.md`, then loop.
