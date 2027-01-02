Check a repair of a branch of bug fixes. First `git checkout --detach <the branch of the input repair.branch>`. Check by running, not only by reading.

Criteria:
1. Each finding of the input `review.findings` is repaired.
2. Each trigger of the original bugs is covered: {{bugs}}
   When the bugs are given as a file of the hunt's folder, read them there. The input `fix.bugs` says what came of each. A bug that it lists as `returned` is not part of the branch: do not check its triggers.
3. The tests pass, apart from those that already failed at the base commit.

The hunt's folder: {{folder}}. Read `map.md` there for the commands you may run and the tests that already failed. A dependency step you cannot run does not fail the check when the tests still run. Do not edit the folder.

Change no code. Take exactly one outcome:

- `pass`: every criterion was checked and holds.
- `fail`: a criterion does not hold, also when another could not be checked. Say in `findings` what does not hold and a different approach to try.
- `not_checked`: everything you could check holds, and something could not be checked: a command you may not run, tests that do not start or do not finish. Say in `findings` what, what you tried and what it printed.
