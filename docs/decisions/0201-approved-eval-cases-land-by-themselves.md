# 0201. Eval cases land on main by themselves

Status: accepted (2026-12-27)

Amends [0200](0200-case-changes-alone-need-no-approval.md), and point 4 of [ADR 0168](0168-evals-first-review-fixes.md).

## Context

`eval-designer` writes cases on its own branch, and they reach `propose_change` as `case_changes` (ADR 0168 §4). The call did nothing with the files: they stayed on the branch until a session outside landed them. Since ADR 0200 a batch of case changes alone asks the human nothing.

## Decision

- **The human's standing decision of 2026-12-27.** A batch with only case changes needs no approval and still lands on `main` automatically. A batch with at least one proposal asks once, its case changes included, and they land on the grant.
- **The server makes the landing task.** Once the gate allows the call, at once or by a grant, it creates one task for `ops`, from `human`, with a $5 cap, no parent, reply thread or cause. Its brief is fixed text (`landingInput`); only the commit, the branch and the files vary, and the grounds it cites: the human's approval when a grant allowed the call, the standing decision otherwise. `ops` still takes tasks from the human and outside sessions only.
- **The server pins a commit.** The branch's commit is taken before the gate and is part of the payload hash, so also of an approval. What it changed since it forked from `origin/main`, as last fetched, must be exactly the listed files, each below an eval folder, none held-out, a symlink or a submodule. Changed case and rubric `.md` files are parsed at that commit with the existing parsers. Fixtures and deeper nesting are not parsed, and a missing judge rubric or workspace fixture is not detected.
- **A tainted thread asks.** In a thread holding an outside event (ADR 0039), `propose_change` always asks, case changes alone included: `risky(propose_change(_, _))` in `rules/core/gate.pl`. ADR 0200's allow did not keep this by itself, and without it text from outside could put files on `main` with nobody asked.
- **One landing task per commit, ever.** The task's id is a hash of the commit. A repeated call makes no second task and names the existing one and its state. A failed or canceled task never leaves that state, so it blocks the commit: cases that did not land need a new commit. After a merge the same call is refused, as the branch "changes nothing since origin/main".
- **What the code enforces and what the brief is trusted with.** The code enforces the checks above and who makes the task; the gate keeps `ops` to its own commands (`claude/` pushes, this repo, a plain merge). That `ops` lands that commit and no other, runs the checks and fails on any mismatch is the brief's text. It checks `headRefOid` right before the merge, which leaves a gap of seconds. Closing it needs `--match-head-commit` in the gate rule for `ops`, not done.
- **Checks in parts.** A command is stopped after 10 minutes and a turn after 15, resumed once. So the brief runs `pnpm check` in four shards, `test/rules-golden.test.ts` alone and then the e2e tests.
- **A narrower check when main moved.** Two full runs do not fit two turns, and the task would fail after the merge without applying. So when `origin/main` differs from the pinned commit, `ops` checks main with `pnpm check test/features/evals`: typecheck, lint, the web build and the eval tests.
- **A restart waits for eval runs.** The evals feature registers `restart.holdWhile`: while the server works on an eval run, a restart asked for by `apply_update` is not pending, and turns go on. An unattended landing must not kill a running eval run.

## Consequences

- **A landing that was not asked has no human look before it.** The server's checks and `ops`' checks are the only guard. The server checks where the files are and that case and rubric files parse, not what they say. So the agent that proposes can also delete or weaken eval cases this way, a deleted file is not parsed, and fixtures are not parsed. The human sees it afterwards, in the task and the pull request.
- When main moved, a failure that only the combination causes, outside the eval tests, is not seen before the restart.
- The hold has no upper limit. A run stuck `running` holds the restart until someone restarts the server by hand.
- The files are pulled, installed and built before the restart, so the checkout is ahead of the running code while the restart is held.
- A run of another process, such as `pnpm cli evals run`, is not waited for.
- `ops` may forget `update_task` on a deliberate stop, and a plain report counts as completed.
- The agent that proposed hears nothing about the landing.

## Alternatives considered

- Ask the human for a case-only batch too: the standing decision is that it does not.
- Open `ops` to tasks from the eval lead: a wider permission, and the agent would write the brief.
- `ops` waits for the eval runs itself: a run can start between its look and the restart.
- No restart after landing cases: main may hold other commits, which would then not be applied.
