Prove the findings of your item. Do not fix them: change no code, only add tests. When your item names a file that holds the findings, read them there.

- The base commit is the input `scope.base`. If `git log --oneline <base>..HEAD` lists commits, the code has moved: judge against `git show <base>:<path>` and say so.
- `map.md`, in the folder of the input `scope.folder`, has the commands you may run. Read it, do not edit it.

For each finding, look for a cheap deterministic check first (a command, query or dry run). Else write a failing test and see it fail for this reason. Then look for the wider class: other places or triggers with the same cause.

Commit the tests with `git add` and `git commit`. The test name and message state the expected rule, not a security hole; a security finding gets no commit, give its proof in your outputs. If a hook refuses a commit, never skip it: leave the test uncommitted. Limit: about 10 minutes. A finding you do not get to is left out of `verdicts`.

Your outputs: `verdicts` has one line per finding, as the document `verdict` says, with the severity of the document `severity`; `branch` is `git branch --show-current`; `tests` is the whole text, with its file, of every test you could not commit, or "none".
