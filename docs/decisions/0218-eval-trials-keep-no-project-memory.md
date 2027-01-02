# 0218. Eval trial repos keep no project memory

- Status: accepted
- Date: 2027-01-01
- Amends [0217](0217-worktree-project-notes.md)

## Context

An eval trial runs in a throwaway repo under `evals/workspaces/` ([ADR 0162](0162-evals.md)). Memory gave each one a project folder, so trial notes piled up and the memory overview listed repos that no turn would work in again.

Since ADR 0217 the overview also asked git for the repo of each task workspace, one after another on the server's only thread. `GET /api/memory` went from about 0.3 s to 1.2 to 1.8 s. Starting a process costs more the larger its parent is: one `git rev-parse` took 2 ms from a 70 MB process, 11 ms from 370 MB and 25 ms from 1 GB.

## Decision

- **A repo under `evals/workspaces/` keeps no project memory** (`keepsNoProject`), asked of a linked worktree's main repo, so server worktrees of a trial repo count too. `remember` with scope `project` says that nothing was saved. `recall`, `forget`, the `## Memory` block, the Claude notes, `memory import`, the feedback details and the overview act as without a project. `memory move-worktrees` skips a folder that would move into such a repo. Folders already on disk are neither read nor deleted.
- **A trial that replays a real repo reads its project notes and never changes them.** Its folder under `evals/workspaces/` is a linked worktree of that repo, so the same rule is also asked of the workspace's own path, before the lookup. `recall`, the notes listed in the `## Memory` block, the Claude notes and the feedback details are the repo's. The block says the project notes are read-only instead of asking for them. `remember` and `forget` with scope `project`, from the agent or from `amend_memory`, say that nothing was saved or removed. `memory move-worktrees` skips, and keeps, a folder stored under a trial's path.
- **A worktree's repo is read from its `.git` entry**, without starting git. This amends ADR 0217's "asks git". A path with no `.git` entry, a main checkout, a submodule, a repo with a separate git dir and a linked worktree of an ordinary repo are all decided from the files.
- **Git is still asked when the files do not settle it:** a linked worktree whose repo may be bare, includes other config, has `extensions` or a repository format other than 0, lacks a file git needs, or belongs to another user, and any process with `GIT_DIR`, `GIT_COMMON_DIR` or `GIT_WORK_TREE` set.

No answer is cached, so none can go stale.

## Consequences

- Over the 94 task workspaces of the live server the overview starts no git process, down from 29.
- The reader holds a copy of some of git's rules. Its tests compare the cases where the two could differ, and a git release that changes them can make it wrong.
- A `core.worktree` set by hand in one worktree's own config, pointing at a folder with no `.git` entry, is not followed.
- `memory move-worktrees` still runs git to check that a path is a repo.
- A server worktree of a replay trial's folder can still change the repo's notes, if a task names it as its workspace: its `.git` entry leads to the real repo and nothing in it names the trial.
- A review of a proposed note on a replay trial's task (ADR 0184) still runs; the write it grants is refused.
