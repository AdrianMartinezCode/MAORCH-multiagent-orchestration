# 0208. The sweep pushes from the main checkout, so the pre-push hook runs

Status: accepted (2026-12-31)

Extends [0203](0203-worktree-and-branch-sweep.md).

## Context

The sweep pushed with the repository's git dir as its working folder. There is no work tree there, so git did not find a relative `core.hooksPath` (Husky sets `.husky/_`), ran no `pre-push` hook and pushed. The default `.git/hooks/pre-push` did run, but inside `.git`, where a command that needs a work tree fails, so the item was kept on every sweep.

## Decision

The push runs in the repository's **main checkout**, or in the git dir when there is none (a bare repository, or a main checkout that is not there). Before it, the item is kept when:

- the folder `core.hooksPath` names is not there, as seen from the folder the push runs in;
- the item's worktree has a `pre-push` hook that git would run there, and the folder the push runs in has none.

## Consequences

- The hook is the main checkout's: it runs on that checkout's files and branch, not on the commit being pushed, and whatever it writes is written there. It has 60 s, then the item is kept.
- A hooks folder that is there but holds no `pre-push` means no hook, as it does for git. So does a `.husky/_/pre-push` whose `.husky/pre-push` script the main checkout's branch lacks.
- A bare repository with a relative `core.hooksPath`, used through linked worktrees, keeps its unpushed commits unless that folder is in the git dir.

## Alternatives considered

- Push from the item's worktree: the agent writes its hooks, so it could skip the check or run code outside the gate; generated folders such as `.husky/_` are often missing there, and a loose branch has no folder.
- Keep every item of a repository with no main checkout: a bare repository with its hooks in `hooks/` pushes correctly today.
