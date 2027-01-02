Check the branch of the input `make.branch` against its base branch `{{base}}`. Your check is executable: run the repo's check commands (tests, types, lint). A failing command, or a test skipped, deleted or weakened in the diff, is blocking.

The criteria of the change:

{{criteria}}

Give `findings`, one entry each, starting with `[blocking]`, `[minor]` or `[not checked]`. A `[not checked]` entry names a check that could not run, with what you tried and what it printed: a command you may not run, a missing dependency, a suite that does not finish. Take exactly one outcome:

- `pass`: every check ran, and nothing is blocking.
- `fail`: something is blocking, also when another check could not run.
- `not_checked`: nothing is blocking in what ran, and a check could not run. Never take `pass` for a check that did not run.

Do not change code, merge or push.
