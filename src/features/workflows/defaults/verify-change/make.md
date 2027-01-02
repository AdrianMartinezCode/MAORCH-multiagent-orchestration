Make this change:

{{request}}

It must meet these criteria:

{{criteria}}

- When the input `make.branch` has no value, this is the first round: write the tests first, then the change, and commit on a new branch of your own.
- When it has one, continue that branch and fix only the blocking findings: those in the inputs `run_checks.findings` and `review.results`. The review's are from its last time, which may be before the last checks: fix what still holds. The input `unchecked.note`, when it has a value, says how a check that could not run was dealt with: fix also what it says failed. Do not weaken, skip or delete a test to make it pass.

Do not merge or push.

Give `branch` (the branch you committed on), `done` (what you changed) and `evidence` (the check commands you ran and what they printed).
