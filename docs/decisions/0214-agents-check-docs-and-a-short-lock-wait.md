# 0214. Agents run `check:docs` and wait 60 s for the full-suite lock

- Status: accepted
- Date: 2027-01-01
- Extends: [0211](0211-one-full-suite-and-a-docs-check.md)

## Context

0211 added `pnpm check:docs` and a lock that a full run waits for without limit. No agent was allowed to run `check:docs`, and an agent's command is cut off after 10 minutes, so a long wait ended in a timeout that did not say why.

## Decision

The agents that may run `pnpm check` may also run `pnpm check:docs`.

Both Claude runners and the Antigravity runner give their process `TEST_LOCK_WAIT_SECONDS=60`, unless the server's own environment already has the variable. A person's shell still waits without a limit.

Exit 75 means the tests did not run. `ops` never merges on it. The other agents run the test files by name, which takes no lock, and report that the full suite was not run.

## Consequences

- On a busy machine an agent gets an answer after a minute, and its full suite is then not run.
- `pnpm check` spends typecheck, lint and the web build before it finds the lock taken.
- After a merge, `check:docs` on `origin/main` sees no change, so it accepts and runs only its tests.
