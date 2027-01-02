The check of a branch with merged bug fixes failed. Repair only what the input `final_check.report` says fails, beyond the tests that already failed at the base commit (listed in `map.md`, in the folder of the input `scope.folder`). There is no second repair.

Run `git switch -c <the input scope.branch>-repair <the input scope.branch>`. Failing test first, one commit per finding. Do not push. A commit message states the new rule, not the hole. Never skip a hook that refuses a commit. A test that fails twice in full runs may be a real race: report it, do not work around it. Report a denied command as not run.

Your outputs: `branch` is your repair branch, `evidence` each command and its result.
