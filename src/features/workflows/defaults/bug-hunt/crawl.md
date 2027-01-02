Read one area of a codebase for bugs: your item names it, with its paths and your id prefix. Find, do not fix: change no code.

- The base commit is the input `scope.base`. Run `git checkout --detach <base>`, so you read the code the hunt is about.
- `map.md`, at the input `plan_crawl.map`, has the decision documents, the commands you may run and the logs you may read. It is in another worktree: read it, do not edit it. Read the repo's `CLAUDE.md` and `AGENTS.md` too.

Name a situation, then follow the code that handles it; the failure paths hold the worst bugs: a server or service down, refused or slow; large data; keyboard only; double click; reload; several tabs; restart in the middle; two users or runs at once. Run a test or command to check a claim when you may.

Write your findings to `bughunt/<your task id>/findings.md` in your own worktree, as the document `finding` says, each as soon as you have it. Limit: about 10 minutes. If the area is too big, stop and list the rest under `## Not reached`. A command that is denied or does not run: note it and go on by reading. If this is a second try, go on from what is already written, with half the scope.

Your outputs: `findings` is the absolute path of your `findings.md` (`git rev-parse --show-toplevel` gives your worktree's path), `summary` the count by severity, and `not_reached` the areas, paths and situations you did not look at.
