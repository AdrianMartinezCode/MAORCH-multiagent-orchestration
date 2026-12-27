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
- **A rejected commit does not land alone.** A batch the human rejected made no task, so the same case changes sent alone would be allowed. The server refuses such a call when its pinned commit was in a rejected `propose_change`: a stored approval holds the prepared call, pinned commit included, so it holds after a restart. A dismissal is no rejection. The limit: it is keyed on the commit, so a new commit is not blocked, the same files and content included. A batch with a proposal asks as before. A rejection is only known once given: case changes sent alone while a batch holding them still waits are not refused.
- **A squash merge.** `ops` merges with `--squash`, so the branch's intermediate commits, which nothing checked, do not enter main's history. The branch is still pushed to GitHub with all its commits, and the pull request keeps them.
- **One landing task per commit, ever.** The task's id is a hash of the commit. A repeated call makes no second task and names the existing one and its state. A failed or canceled task never leaves that state, so it blocks the commit: cases that did not land need a new commit. After a merge the same call is still allowed: with the squash merge the commit is not an ancestor of main, so the branch still shows its changes. It makes no second task and names the existing landing task and its state (`completed`).
- **What the code enforces and what the brief is trusted with.** The code enforces the checks above and who makes the task; the gate keeps `ops` to its own commands (`claude/` pushes, this repo, a pull request merge with no extra flag). That `ops` lands that commit and no other, runs the checks and fails on any mismatch is the brief's text. It checks `headRefOid` right before the merge, which leaves a gap of seconds. Closing it needs `--match-head-commit` in the gate rule for `ops`, not done.
- **Checks in parts.** Not any more: one command. A command is stopped after 10 minutes and a turn after 15, resumed once. The brief first ran the whole suite in four shards, `test/rules-golden.test.ts` alone and the e2e tests. The first real landing (commit b89069ef, one line in one case) failed there: shard 3 of 4 did not end within 10 minutes, twice. The full suite does not fit `ops`' limits on this machine, so every landing would fail. A landing can only change files below eval folders, which the server checks before the task exists, so the brief runs only what such files can break: one `pnpm check <tests> --reporter=dot --silent`, that is typecheck, lint, the web build and the tests of `LANDING_TESTS` (`src/features/evals/domain/landing-tests.ts`). Those tests read the content of a file below `agents/*/evals`, `teams/*/evals`, `evals/fixtures` or `evals/rubrics`. `test/setup-eval-reads.ts` fails any test file that reads one and is not listed. It does not see a child process's reads or reads of a copy. A red check fails the landing for good and a busy machine alone timed tests out, so `vitest.config.ts` gives each test and hook 60 s, except where a test sets its own limit.
- **A narrower check when main moved.** When `origin/main` differs from the pinned commit, `ops` runs the same command on main. So it is no longer narrower than the check before the merge.
- **A restart waits for eval runs.** The evals feature registers `restart.holdWhile`: while the server works on an eval run, a restart asked for by `apply_update` is not pending, and turns go on. An unattended landing must not kill a running eval run.

## Consequences

- **A landing that was not asked has no human look before it.** The server's checks and `ops`' checks are the only guard. The server checks where the files are and that case and rubric files parse, not what they say. So the agent that proposes can also delete or weaken eval cases this way, a deleted file is not parsed, and fixtures are not parsed. The human sees it afterwards, in the task and the pull request.
- A failure outside the listed tests is not seen before the merge, nor, when main moved, before the restart. The e2e tests do not run either, and the guard does not watch them. The first real landing is why: the full suite could not finish.
- The hold has no upper limit. A run stuck `running` holds the restart until someone restarts the server by hand.
- The files are pulled, installed and built before the restart, so the checkout is ahead of the running code while the restart is held.
- A run of another process, such as `pnpm cli evals run`, is not waited for.
- `ops` may forget `update_task` on a deliberate stop, and a plain report counts as completed.
- The agent that proposed hears nothing about the landing.
- `pnpm cli worktrees --prune` does not remove the worktrees and branches of landed `eval-designer` tasks: squashed commits never enter main, so they stay until removed by hand.
- **Known follow-up: taint is lost across tasks.** A tainted agent can create a task for a non-coding agent, whose `report_behaviour` starts an untainted `eval-lead` investigation, which may now land cases unasked. The hop is older than this decision, but this decision removes the question that ended it.

## Alternatives considered

- Ask the human for a case-only batch too: the standing decision is that it does not.
- Open `ops` to tasks from the eval lead: a wider permission, and the agent would write the brief.
- `ops` waits for the eval runs itself: a run can start between its look and the restart.
- No restart after landing cases: main may hold other commits, which would then not be applied.
