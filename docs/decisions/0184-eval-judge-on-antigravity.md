# 0184. The eval judge runs on antigravity-cli, with no tools

- Status: accepted
- Date: 2026-12-25
- Amends: [0162](0162-evals.md) §5, [0181](0181-antigravity-cli-runner.md)

## Context

The judge ran on a native model. The human wants it able to run on a Google model through `agy`. That runner told every agent to use agentbus tools, gave each thread its own worktree, and reports no cost, so the $1 cap of a judging call never stops it.

## Decision

- `eval-judge` uses `runner: antigravity-cli`. The effort is part of the model name, because a cached verdict is keyed by the model name alone.
- A toolless agent on this runner gets its own prompt and a short runtime note: no tool, team or workspace instructions. It is offered no agentbus tool, and the gate still denies agy's own tools.
- That prompt keeps the soul but leaves out `user/USER.md`: the human approved sending judged items to Google, not their preferences.
- A toolless agent runs in the shared empty repo `.no-repo`, whatever its workspace. It never runs in a checkout, where a write could land if the hook died.
- One call of the judge sample creates at most 40 judge tasks (`--max-items`). Cached verdicts do not count. The $1 cap stays.

## Consequences

- No worktree or branch is left per judged item.
- There is no fallback model (ADR 0162 §5 had a Claude one), so if `agy` is signed out or out of quota, grades come out `unknown`.
- Judged items (task input, result, tool calls) go to Google under the human's own `agy` account and quota.
- Verdicts are cached and calibrated per judge model, so a new model starts uncalibrated, and `--stale` does not judge old items again for it.
- If the hook died, a landed write would stay in `.no-repo`, where later judge turns run.
