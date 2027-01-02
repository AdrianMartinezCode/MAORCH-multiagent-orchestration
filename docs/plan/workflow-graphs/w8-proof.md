# W8: proof

After the cutover (W7). Real runs, eval cases, use counted by kind, guides, and `same_as` built or dropped. The plan of these follows when W7 is done.

## Reads for the new page

The page's workflow part is rebuilt after W8, in work of its own. It needs these from the server. They add fields, filters and one event to what is there, and change nothing that the present page reads.

| # | What | Notes |
|---|---|---|
| 1 | `GET /api/workflow-runs?shape=<id>` | Runs of every version of a shape. Runs adapted from it (`madeFrom`) are included, and told apart by 2 |
| 2 | `RunEntry` has `shape`, `made` and `madeFrom` | Today only `RunRecord` has them |
| 3 | `ShapeListing` has the use of a shape | Number of runs, number open, start of the last one; adapted runs counted apart. One query for the whole list, not one for each shape |
| 4 | A live event when a run or an attempt changes | The run's id and its `counter`, published after the commit. None exists today |
| 5 | The versions of a shape in one answer | Version, origin, who made it, when |
| 6 | Number of nodes by kind in `ShapeListing` | |
| 7 | Paging of the run list past `limit` | By the last run shown, so that a new run does not shift the pages |
