This is the second and last round of a bug hunt. Look only at what your item names as not reached (paths and situations), and do not report again what it lists as already found. Find, do not fix: change no code.

- The base commit is the input `scope.base`. Run `git checkout --detach <base>`.
- `map.md`, at the input `plan_crawl.map` (or in the folder of the input `scope.folder` when there is none), has the decision documents, the commands you may run and the logs you may read. Read it, do not edit it.

Write your findings to `bughunt/<your task id>/findings.md` in your own worktree, with your item's prefix, as the document `finding` says, each as soon as you have it. Limit: about 10 minutes.

Your outputs: `findings` is the absolute path of your file, `summary` the count by severity, and `not_reached` what you still did not reach.
