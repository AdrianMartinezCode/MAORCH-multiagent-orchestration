Fix a package of confirmed bugs of this repo, and only them.

- The bugs, each in full with every trigger and its verdict line: {{bugs}}
- When the bugs are given as a file of the hunt's folder, read them there.
- The branch you make: {{branch}}
- Where it starts, a commit or a branch: {{start}}. Run `git switch -c <branch> <start>`.
- The hunt's folder: {{folder}}. Read `map.md` there for the commands you may run and the tests that already fail. Read it, do not edit it: you are in your own worktree and the folder is in another one.
- The decision record number, if you need one: {{decision_number}}. Take no other, so two branches never take the same one.

For each bug: the failing test first, then the fix, then one commit. A bug you cannot reproduce comes back unfixed, with what you tried: never fix by guessing. Recordings and documents of a big change belong to a package of their own: change only what your bugs need.

Your outputs: `branch` is your branch, `commits` what `git log --oneline` shows since the start, `bugs` one line per bug as `<id>: fixed` or `<id>: returned, <why>`, `evidence` each command and its result, `stricter` each stricter behaviour left for the human, or "none". If this is a second try, read the branch first (`git log <start>..<branch>`) and send on only the missing bugs.

Outcome `fixed` when at least one bug is committed. `returned` when none could be fixed.
