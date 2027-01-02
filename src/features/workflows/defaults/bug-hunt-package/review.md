Review one branch of bug fixes. This is a fix, not a feature.

- The branch: the input `fix.branch`. Its base: {{start}}.
- It must fix these findings, each quoted in full with every trigger: {{bugs}}
- The hunt's folder: {{folder}}. Read `map.md` there for the commands you may run and the tests that already failed at the base commit. Do not edit the folder.

Answer first: is every trigger covered (one line per bug), and does the fix break something new? Then your usual findings, each with its severity (Critical, Important or Minor) and `path:line`.

Report only. Outcome `fail` when a trigger is not covered or there is a Critical or Important finding, with each in `findings`; `pass` otherwise, with the minor ones in `findings` (the hunt's report lists them).
