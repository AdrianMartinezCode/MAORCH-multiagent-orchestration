# 0201. Approved eval cases land on main by themselves

Status: accepted (2026-12-27)

## Context

`eval-designer` writes cases on its own branch and the human approves them in the `propose_change` batch (ADR 0168 §4). The approval did nothing more: the files stayed on the branch until a session outside landed them.

## Decision

- **The server makes the landing task.** On the grant it creates one task for `ops`, from `human`, with a $5 cap, no parent, reply thread or cause. Its brief is fixed text (`landingInput`); only the commit, the branch and the files vary. `ops` still takes tasks from the human and outside sessions only, and no gate rule changed.
- **The human approves a commit.** The branch's commit is pinned before the gate and is part of the hash and the approval. Its diff against `origin/main` must be exactly the listed files, each below an eval folder, none held-out, a symlink or a submodule. Changed case and rubric `.md` files are parsed at that commit with the existing parsers. Fixtures and deeper nesting are not parsed, and a missing judge rubric or workspace fixture is not detected.
- **The human's approval is what lets ops merge.** A batch with case changes must therefore always ask, also one with no proposal.
- **What the code enforces and what the brief is trusted with.** The code enforces the checks above and who makes the task; the gate keeps `ops` to its own commands (`claude/` pushes, this repo, a plain merge). That `ops` lands that commit and no other, runs the checks and fails on any mismatch is the brief's text. It checks `headRefOid` right before the merge, which leaves a gap of seconds. Closing it needs `--match-head-commit` in the gate rule for `ops`, not done.
- **Checks in parts.** A command is stopped after 10 minutes and a turn after 15, resumed once. So the brief runs `pnpm check` in four shards, `test/rules-golden.test.ts` alone and then the e2e tests.
- **A narrower check when main moved.** Two full runs do not fit two turns, and the task would fail after the merge without applying. So when `origin/main` differs from the approved commit, `ops` checks main with `pnpm check test/features/evals`: typecheck, lint, the web build and the eval tests.
- **A restart waits for eval runs.** The evals feature registers `restart.holdWhile`: while the server works on an eval run, a restart asked for by `apply_update` is not pending, and turns go on. An unattended landing must not kill a running eval run.

## Consequences

- When main moved, a failure that only the combination causes, outside the eval tests, is not seen before the restart.
- The hold has no upper limit. A run stuck `running` holds the restart until someone restarts the server by hand.
- The files are pulled, installed and built before the restart, so the checkout is ahead of the running code while the restart is held.
- A run of another process, such as `pnpm cli evals run`, is not waited for.
- `ops` may forget `update_task` on a deliberate stop, and a plain report counts as completed.
- The agent that proposed hears nothing about the landing.

## Alternatives considered

- Open `ops` to tasks from the eval lead: a wider permission, and the agent would write the brief.
- `ops` waits for the eval runs itself: a run can start between its look and the restart.
- No restart after landing cases: main may hold other commits, which would then not be applied.
