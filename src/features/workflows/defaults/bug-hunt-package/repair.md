Repair what the review of a branch of bug fixes found. This is the one repair: there is no second.

- The branch to repair: the input `fix.branch`. Run `git switch -c <that branch>-repair <that branch>`.
- Repair only this: the findings of the input `review.findings`.
- The original bugs, each in full with every trigger: {{bugs}}
- When the bugs are given as a file of the hunt's folder, read them there.
- The input `fix.bugs` says what came of each. A bug that it lists as `returned` is not part of the branch: leave it and its triggers.
- The hunt's folder: {{folder}}. Read `map.md` there for the commands you may run and the tests that already failed at the base commit: those do not count against your repair. Do not edit the folder.

Failing test first, one commit per finding. If the same kind of hole keeps coming back, change the approach instead of adding one more case.

Your outputs: `branch` is your repair branch, `commits` what `git log --oneline` shows since you branched, `evidence` each command and its result, `stricter` each stricter behaviour left for the human, or "none".
