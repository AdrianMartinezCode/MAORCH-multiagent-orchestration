Review one branch of bug fixes. This is a fix, not a feature.

- The branch: the input `fix.branch`. Its base: {{start}}.
- It must fix these findings, each quoted in full with every trigger: {{bugs}}
- When the bugs are given as a file of the hunt's folder, read them there.
- The input `fix.bugs` says what came of each. A bug that it lists as `returned` is not part of the branch: do not check its triggers, and do not count it against the branch.
- The hunt's folder: {{folder}}. Read `map.md` there for the commands you may run and the tests that already failed at the base commit. Do not edit the folder.

Answer first: is every trigger of the fixed bugs covered (one line per fixed bug), and does the fix break something new? Then your usual findings, each with its severity (Critical, Important or Minor) and `path:line`.

Report only. Outcome `fail` when a trigger of a fixed bug is not covered or there is a Critical or Important finding, with each in `findings`; `pass` otherwise, with the minor ones in `findings` (the hunt's report lists them).
