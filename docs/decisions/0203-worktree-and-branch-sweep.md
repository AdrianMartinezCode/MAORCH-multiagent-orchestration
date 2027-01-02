# 0203. The server sweeps worktrees and branches

Status: accepted (2026-12-29)

Extends [0051](0051-worktree-per-instance.md), [0116](0116-task-timeout-resume-once.md) and [0117](0117-stalled-task-watchdog.md). Spec: [worktree sweep](../plan/worktree-sweep/spec.md). Guide: [sweeping worktrees and branches](../guides/claude-code-agents.md#sweeping-worktrees-and-branches).

## Context

Cleanup was manual (`pnpm cli worktrees --prune`) and trusted folder names. It counted the commits of the branch named after the folder, not of the worktree's HEAD, so detached or switched work could be lost. It compared with the workspace's checkout, so commits on no remote could read as merged. It never saw a branch without a worktree.

## Decision

- **The server sweeps, when asked to.** `serve --sweep-worktrees` sweeps at start and hourly. The flag authorises it to push and open draft pull requests with no approval each time. Without it nothing is swept; `run` and `--db :memory:` never sweep.
- **By name and real HEAD.** agentbus made the `<agent>@<thread>` folders of its worktrees folder and the `agent/<agent>@<thread>` branches. Both the worktree's HEAD and the branch tip are judged.
- **Delete only what the live remote confirms.** `git ls-remote`, never `origin/*`. Removal is `git worktree remove` without `--force` and `git update-ref -d` with the expected sha, after everything is read again.
- **Unpushed work becomes a draft pull request**, from a new `agentbus/*` branch pushed without force, after a scan for secrets and, unless the repo is private, other repos' names. A closed pull request counts as decided. At most 5 are open per repo.
- **Local branches win.** A commit on no remote that another local branch holds is kept with no pull request. That includes agent-made branches not named `agent/<agent>@<thread>`, such as `claude/*`.
- **Holds and grace.** Unfinished task trees, waiting messages, open tasks naming the item and `evals:*` trees hold it; then 3 days, or 14 when the database has no task for it.
- **Kept after a timeout or a stall** (0116, 0117): the worktree and branch stay, its commits can still get a pull request.
- **Three parts.** Reading (`sweep-facts.ts`), deciding (`sweep-plan.ts`, `core/domain/worktree-sweep.ts`) and changing (`sweep-apply.ts`), so the dry run cannot reach code that deletes. Git and `gh` run async, one process at a time.

## Consequences

- The server writes to GitHub on its own, limited to new `agentbus/*` branches and draft pull requests.
- Some items stay until a human looks. `pnpm cli worktrees` says why.
- `worktrees` is now a dry run and `--prune` runs a whole sweep, so ops suggests only the dry run.
- A squash merge counts as landed, so the sweep can remove the landed eval branches that [0201](0201-approved-eval-cases-land-by-themselves.md) says `--prune` leaves.
- The lock is per database, the report `worktree-sweeps.jsonl` is never trimmed, and commits dropped by a reset go with the worktree's reflog.

## Follow-ups

- [0204](0204-sweep-scan-fewer-false-alarms.md): the scan knows more key formats and raises fewer false alarms.
- [0205](0205-sweep-gaps-before-switching-on.md): bug hunts stay off a public repository, failed commits give up their PR slot, removals get 10 minutes, and loose agent branches and `data/browser/` no longer stay.

## Alternatives considered

- Ask for approval before each push: rejected by the human.
- Remove at the end of each task: a finished task's files are still used, for example to continue a bug hunt.
- `git cherry` or patch ids to find landed work: they ignore whitespace.
