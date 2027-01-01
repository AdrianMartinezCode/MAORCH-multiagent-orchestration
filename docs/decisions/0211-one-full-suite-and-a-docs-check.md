# 0211. One full test suite at a time, and a short check for docs-only changes

- Status: accepted
- Date: 2027-01-01
- Extends: [0201](0201-approved-eval-cases-land-by-themselves.md) (its guard now holds a second test list)

## Context

Every worktree runs its own checks. On a 6-core machine, four or five full Vitest suites ran at once: a full run took 443 to 1634 s, tests failed on their time limits, and a rename that touched only docs, `package.json` metadata and the page title waited over 44 minutes for `pnpm check`.

## Decision

**A machine-wide lock for the full suite.** `pnpm test` is `scripts/test.ts`. A run with no file filters first takes `flock` on `~/.cache/multi-agent-orchestration/test-suite.lock` (the account's home, shared by every worktree and clone of the user). Vitest's own parser says what is a filter, so a flag's value is not taken for one. A filtered run takes no lock. The script holds the lock itself and Node closes the descriptor on exec, so the kernel frees it when the script dies and a stray child cannot keep it. While waiting it names the holder; `TEST_LOCK_WAIT_SECONDS` limits the wait, and then it exits 75 without running the tests. Without `flock` (macOS) it says so and runs. Typecheck, lint and the web build stay outside the lock.

**`pnpm check:docs`** runs typecheck, lint, the web build and only the tests of `DOCS_TESTS` (`scripts/lib/docs-tests.ts`), with no lock. It first compares the branch and the working tree with the merge base with `origin/main`, and refuses when anything else changed or git cannot tell. The docs-only set is root `*.md`, `docs/**`, `web/index.html`, and `package.json` when only `name`, `description` or `repository` changed. The markdown of `agents/`, `teams/`, `workflows/`, `shared/`, `plugin/`, `user/` and `rules/` is behaviour and is not in it.

**The list stays complete** through the guard of 0201: `test/setup-eval-reads.ts` fails a test file that reads a docs-only file and is not listed. A library's own read of `package.json` does not count. The guard does not see folder listings, a child process's reads or reads of a copy.

## Consequences

- One full run at a time is slower in total when the machine could have carried two, and a run can now wait without limit.
- The lock covers `pnpm test` and `pnpm check` only. `pnpm vitest`, `pnpm test:e2e` and a branch from before this change run unlocked.
- A script killed with `SIGKILL` frees the lock although its Vitest may still be running.
- Only positional filters count. `--changed`, `--shard` or `--dir` without one still take the lock, and so does a watch run, which holds it until it ends.
- A local `origin/main` that is behind makes `check:docs` see more changes, never fewer.
