Write `bugs.md` in the hunt's folder (input `scope.folder`) as the document `bugs-file` says, critical first, and settle which bugs to fix.

The verdict lines are in your inputs (a continued hunt has them in `run.md`); they count, not an overall pass or fail. Write them into `run.md` too. Grade each bug yourself with the document `severity`: a verdict's severity outweighs the crawler's guess. Findings `not reproduced` or `accepted by` a decision are listed apart, neither ranked nor fixed; one that contradicts a recorded decision is listed for the human. A finding nobody checked is listed as "not validated". A proof test is on the prover's branch unless a hook refused it or it is a security one: then keep its text in `bugs.md`.

- Nothing confirmed: outcome `nothing_found`.
- Find only (asked for in the input `scope.settings`, or because the tests cannot run): outcome `find_only`.
- Else settle the pick. When the task names the bugs to fix, ask nothing. Otherwise ask with `mcp__agentbus__ask_human`, once, offering critical and major plus minors in the same files, then end your turn. Count the tasks and budget left: a package of fixes takes at least two tasks (fixing and reviewing), and checking the whole takes one more. Fix what fits and leave the rest `open`. Mark the picked bugs `picked`: outcome `fix`.

Your output `bugs` is the absolute path of `bugs.md`, and `summary` its first line and what is left open.
