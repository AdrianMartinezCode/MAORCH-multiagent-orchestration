Check the branch of the input `make.branch` against its base branch `{{base}}`. Your check is executable: run the repo's check commands (tests, types, lint). A failing command, or a test skipped, deleted or weakened in the diff, is blocking.

The criteria of the change:

{{criteria}}

Give `findings`, one entry each, starting with `[blocking]` or `[minor]`. Take `pass` when nothing is blocking, and `fail` otherwise. Do not change code, merge or push.
