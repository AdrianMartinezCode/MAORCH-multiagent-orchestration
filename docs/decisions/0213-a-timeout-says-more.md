# 0213. A timeout says more: the note, and the branch of a task that failed

Status: accepted (2027-01-01)

Amends [ADR 0116](0116-task-timeout-resume-once.md) (the resume note and the failure text).

## Context

An eval review of `debugger` read its 16 tasks that timed out in 14 days. All six that timed out twice had already committed a fix, then ran more tests and were cut before reporting. The caller read only `timed out twice: <error>` and did not know there was work to take. The causes are inferred from the order of the steps.

## Decision

- **The resume note says the rules**: a turn is stopped after 15 minutes, a second stop fails the task, do not start a full test run, and if the work is committed (or done, with no file changed), report now and say what was not run. The number comes from `TURN_TIMEOUT_MS`, which the runners' timer uses.
- **The failure names the branch.** When a task fails on its second timeout, its error goes on after `timed out twice: <error>` with the branch of the agent's worktree and the commits on it that its base does not have: the newest 10 as `<short sha> <subject>`, then `and N more`.
- **The base** is what the repo the worktree came from has checked out (`HEAD..<branch>`). The branch's start point is not stored.
- git is read through the `TaskBranchReader` port. With no worktree, no such commit, or a git read that fails or takes more than 5 seconds, the error is as before.

## Rejected

- Storing the branch's start commit when the worktree is made: a new write path, for a list that only has to help a reader find the work.
- Naming the branch on every failure: the case seen is the double timeout.

## Consequences

- An agent with one worktree for all its threads (persistent, in its default workspace) has one branch, so the list can hold commits of earlier tasks.
- A branch that continued another one also lists that one's commits, if the base does not have them.
- A terminal's milestone line clips the error to 160 characters, so it shows the branch's name at most; `get_task` and the caller's message show all of it.
- `debugger` also commits before its full test run (its prompt and `root-cause`).
