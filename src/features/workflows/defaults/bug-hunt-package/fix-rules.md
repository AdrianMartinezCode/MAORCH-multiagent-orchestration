These bind the approach you choose too.

- A fix never refuses input that the standard or the project's own docs allow. If closing a trigger needs that, keep the behaviour, correct the text that promises too much, and offer the stricter behaviour in your output `stricter` as the human's choice.
- Failing test first, then the fix, then one commit per bug or finding. Commit each as it is done.
- A proof test is never merged from its branch: read it with `git show <proof branch>:<file>` and write the file yourself. A test that was not committed is on no branch: its text is under its bug.
- Do not push. A commit message states the new rule, not the hole, and no security finding goes in a decision record or a note.
- Tests that already failed at the base commit (listed in `map.md`) are left alone, unless a bug you fix is why they fail.
- If a hook refuses a commit, never skip it. When your change is why it fails, fix that. When it fails only for tests that already failed at the base commit, leave your work uncommitted and give your worktree's path (`git rev-parse --show-toplevel`), the files changed and the hook's output in your outputs.
- Report each command you ran with its result.
- A turn is stopped at 15 minutes and resumed once: write results down as you go, and split a test command that takes over 8 minutes by folder.
