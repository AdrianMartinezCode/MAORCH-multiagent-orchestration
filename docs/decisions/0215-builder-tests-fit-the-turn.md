# 0215. The builder's tests fit the turn

Status: accepted (2027-01-01, approved by the human)

Extends [ADR 0213](0213-a-timeout-says-more.md).

## Context

In 14 days the turn timer stopped 137 of `builder`'s 640 finished tasks, and 34 of them failed. Of those 34, 24 spent over 7.5 minutes on broad test runs, against 12 of the 503 tasks with no timeout. The work was usually committed; the report was lost (review `t_81ecd4e8`). ADR 0213 tells an agent the limit only after a first stop.

## Decision

1. **`builder` runs the full test command at most once**, after it has run the tests of what it changed, typecheck and lint, and committed. It does not run it at all when the brief limits the tests, someone else runs it, or it takes longer than a turn. It never splits it into batches to cover the suite, nor starts a cut run again. This wins over a repo rule to run it before every commit.
2. **`lead` briefs within the limit** (`delegating-tasks`): no full suite for `builder`, whole or in pieces, above about 5 minutes (here `pnpm check` takes 10 to 25). The brief names the test files and says who runs the full check (`ops`, before a merge), also for an acceptance check copied from a plan.
3. **The server says the limit on a task's first turn.** The Claude runners (CLI and SDK) put a runtime note in the prompt of a `task` message in a task thread: the timer in force, that the task fails on the second stop, to commit each finished piece and to start no run that may not finish in time. A turn resumed after a timeout keeps its resume note instead. Later turns and messages outside a task get neither.

The Antigravity and native runners are left as they are. Native turns have no turn timer, and no agent uses the Antigravity runner.

## Consequences

- `builder` can report a change without a full run, so whoever merges must run the full check.
- Only `task` messages carry the note: a session that starts again on a later message of the task does not get it.
- The resume note still takes its minutes from `TURN_TIMEOUT_MS`, not from a runner's own setting.
