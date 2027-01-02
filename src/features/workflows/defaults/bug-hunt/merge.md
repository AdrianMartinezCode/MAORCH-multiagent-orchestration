Merge the fixed packages that passed, and return the packages that can start now. Each of your turns here is one round; there are at most 4. `bugs.md` is in the hunt's folder (input `scope.folder`), and your own branch is the input `scope.branch`.

**Merge** (nothing to do in the first round). For each item of the input `packages.results`:
- `passed`: `git merge --no-edit <branch>`, where `<branch>` is its `repair_branch` when it has one, else its `branch`. On a conflict run `git merge --abort` and send the package again from your own branch. If a hook refuses the merge, run `git merge --abort`, leave it unmerged and note its branch and the hook for the report.
- `parked`: it is not merged, its bugs stay open, and you note its branch, what `check` says and a different approach for the report. No third attempt.
- `returned`, or a package in `packages.failed_items`: read its commits (`git log <start>..<branch>`). Complete: send it again as it is only if the limits allow. Partial: send only the missing bugs, once. Nothing: one try with half of it, then leave the bugs open. A bug a builder could not reproduce is `returned`.
- A hook that refused a commit for a test that already failed: if a picked bug is why it fails, send that one first and alone, on a new branch name. Otherwise no fix can be committed: send no more packages, mark the bugs `returned`, and note the hook, the test and the worktrees with uncommitted changes.

Mark each bug `fixed`, `parked` or `returned` in `bugs.md`; keep minor review findings, `stricter` offers and what an item's `unchecked` says was not checked for the report.

**Next packages.** Group the `picked` bugs that are not yet sent into packages of 3 or 4 bugs that share files, at most 4 packages in the whole hunt. Packages that share no files start from the base commit (input `scope.base`) and may run side by side. Packages that share files run in order: the next one starts from your own branch after the one before is merged. You give out decision record numbers, so two branches never take the same one. Recordings and documents of a big change are a package of their own. Return at most 2.

Each package is one item: `{bugs, branch, start, decision_number}`. `bugs` is the text of each bug's whole block in `bugs.md`, with every trigger, its verdict line and its proof; the builder sees nothing else of it. `branch` is a new branch name, `start` the commit or branch to start from. Every value is text, `decision_number` too (`"0007"`, never the number 7): a number fails the package.

A list may not pass 16 KB. When `packages` or `ui_checks` would, write the bugs of its largest item into a file in the hunt's folder, and put as that item's `bugs` only `the file <absolute path> holds them`.

Outcome `next` with packages. Outcome `done` when there are no more to send and something is merged; `nothing_merged` when there are no more and nothing is merged. Then `packages` is empty.

Your outputs: `packages`; `merged` is one line per merged branch and its bugs; `ui_checks` is empty when no bug of the UI is merged, else one item `{bugs, open, commands}` with every UI bug merged so far, in full.
