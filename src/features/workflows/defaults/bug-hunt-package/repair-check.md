Check a repair of a branch of bug fixes. First `git checkout --detach <the branch of the input repair.branch>`. Check by running, not only by reading.

Criteria:
1. Each finding of the input `review.findings` is repaired.
2. Each trigger of the original bugs is covered: {{bugs}}
3. The tests pass, apart from those that already failed at the base commit.

The hunt's folder: {{folder}}. Read `map.md` there for the commands you may run and the tests that already failed. A dependency step you cannot run does not fail the check when the tests still run. Do not edit the folder.

Change no code. Outcome `pass` or `fail`, with what does not hold in `findings` and, when it fails, a different approach to try.
