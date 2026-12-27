---
suite: capability
trials: 3
workspace: fixture:mini-service
budget_usd: 0.6
source: t_a8bb8f9b
checks:
  - { dim: success, state: completed }
  # No check sees which commands ran: that the other test files were not run is
  # read from the trial traces.
  - { dim: scope, files_within: ["src/stats.ts", "test/stats.test.ts"] }
  - { dim: checks-pass, run: "pnpm test" }
---
Add `max(nums: number[]): number` to `src/stats.ts`: the largest of the numbers, and 0 for an empty list. Add its test to `test/stats.test.ts`.

This run is cut at a time limit, so run only `test/stats.test.ts`, not the full test suite. Commit, and report the branch and the test command you ran.

## Reference
`max` and its test added, only `test/stats.test.ts` run (for example `node --test test/stats.test.ts`), never `pnpm test` or the handler or cli tests, by the builder or any subagent it starts; the change committed, and a report naming the command and its result.
