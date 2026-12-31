# 0205. The sweep: bug hunts, PR slots, removals and leftovers

Status: accepted (2026-12-29)

Extends [0203](0203-worktree-and-branch-sweep.md) and [0199](0199-bug-hunt-team.md). Plan: [gaps of the worktree sweep](../plan/worktree-sweep/gaps.md). The scan's changes are in [0204](0204-sweep-scan-fewer-false-alarms.md).

## Context

A dry run before switching the sweep on showed that it would publish reproductions of unfixed bugs, that a commit which can get no pull request could keep a slot for ever, that a removal could be killed half way, and that many items could never be cleared.

## Decision

**Bug hunts stay off a repository GitHub does not confirm as private.** This is checked when planning and again before a push or a pull request. A commit is kept when:

- a task in the item's task tree went to team `bughunt`, `bughunt-lead` or `bug-crawler`, or one of the two agents asked for it (a task made from a chat thread has no parent task);
- an input in that tree starts with `Workflow: bug-hunt`, names a `bughunt/` path, or asks to reproduce or refute bug reports. A chat thread's messages count the same way;
- the task or thread is unknown to the database;
- it holds a commit, not on the default branch, of another item that is one of the above, or of any other `agent/*` branch.

**PR slots go to commits that can use them.** A commit whose branch name or pull request text is unsafe is kept before slots are counted. A publish that fails is written to `worktree-sweeps.jsonl` with `noPr`, and remembered in `worktree-no-pr.json` beside it, which the next sweep and the dry run read: the report is never trimmed, so no sweep reads it. Commits not yet tried get slots first, then the longest-ago failure. Nothing is excluded or expires.

**A removal has 10 minutes.** When git is killed, the sweep restores the worktree's `.git` file and missing tracked files, and reports the item kept, cut short. A folder that cannot be restored is reported half removed, with its path. Neither counts as removed.

**Fewer leftovers.**

- What lies below `__pycache__`, `.pytest_cache`, `.mypy_cache` or `.ruff_cache` is rebuildable. There is no such rule for `build`, `dist` or `coverage`: a file listed there on its own, such as `build/.env`, still keeps the folder.
- `data/browser/` (screenshots of e2e runs) is moved aside like `runs/`. Anything else under `data/` keeps the folder.
- A loose branch, `agent/<id>-…` or `agent/<id>/…` where `<id>` is a known agent, is agentbus's. It has the usual holds and, having no task, 14 days of grace. A static agent's `agent/<id>` and a branch naming no known agent count as yours.

## Consequences

- The rule for a request's wording is a heuristic. A reproduction asked for in other words, outside the team, can be published.
- On a public repository, commits not on the default branch that only a loose branch holds stay until a human deals with them, as do the items that hold or wait for them.
- A loose branch checked out in another worktree is kept until that worktree is gone.
- A server or machine that dies during a removal is not repaired.
- Moved screenshots add to `worktree-files/`, which is never trimmed: about 127 MiB from 31 worktrees of this repo, at most 6.7 MiB each.

## Alternatives considered

- Recognise a bug hunt by the commit message: it is free text.
- Keep only what the `bughunt` team's tree made: the two reproductions of the last dry run were direct builder tasks.
- Give up on a commit after some failed publishes: a passing GitHub error would lose its pull request.
