Write `report.md` in the hunt's folder (input `scope.folder`) and end the hunt with it. Every input can be missing when its step failed or did not run: say so as not covered, never as done. `bugs.md` and `run.md` in the folder hold the rest; write into `run.md` what is still missing there (findings files, verdict lines), so the hunt can be continued.

The report holds: counts by severity; the bugs fixed, with their branch; those open, parked (with a different approach) or returned; findings not reproduced or accepted by a decision; each stricter behaviour a fix left for the human to choose; minor review findings; the tests that already failed at the base commit; what was not covered or not run (also the base commit, so uncommitted work is out, areas left out, and a UI not opened); what the browser check still sees broken, as `open`; the cost; and your branch (input `scope.branch`) with the command to merge it, `git merge <branch>`. Merging is the human's, never yours. Unfixed security findings stay in the folder and your answer.

When the limits stopped something, end with the exact text of the follow-up task: `Continue <the hunt's folder> from <step>, budget $<n>[, fix: <ids>]`.
- `<step>` is the first not finished: `crawl`, `validate`, `rank` or `fix`. A hunt stopped in fixing or checking continues from `fix`, with the bugs not merged. With nothing crawled yet, say to send the hunt again instead.
- `<n>` is what the sizes table gives for what is left, at most $45.
- `fix: <ids>` names the bugs to fix when they are picked; leave it out otherwise.

Give the report as your answer to the task. If something in the hunt looked wrong, report it (`shared:reporting-behaviour`), and save at most two notes with `mcp__agentbus__remember`, only about hunting bugs.

Your outputs: `report` is the absolute path of `report.md`, `summary` what was found and fixed and the merge command, and `follow_up` the follow-up task, or "none".
