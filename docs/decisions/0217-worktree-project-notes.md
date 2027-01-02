# 0217. A git worktree's project notes are its repo's

- Status: accepted
- Date: 2027-01-01

## Context

Project notes are kept by the path of a turn's workspace ([ADR 0125](0125-scoped-agent-memory.md)). A workspace that is a linked git worktree, such as `<repo>/.claude/worktrees/<name>`, had its own notes folder. A turn there did not see the repo's notes or the human's Claude Code notes for the repo, and the notes it saved were not read again once the worktree was gone. [ADR 0151](0151-claude-memory-bridge.md) said a task run in a worktree still finds the notes of the main repo. That was not so.

## Decision

- **Memory maps a linked worktree to its main worktree.** A new out port, `ProjectRepoReader`, asks git (`adapters/out/git/git-project-repo.reader.ts`). It applies to project notes (`remember`, `recall`, `forget`, the `## Memory` block), to the Claude notes a turn sees and to the repos of the memory overview. Only memory maps: the runners still work in the given worktree.
- **Only the top of a linked worktree maps.** These keep the path as given: a subfolder (of a worktree too), a plain folder, a separate repo nested inside another, a submodule, a worktree of a bare repo, a missing path and any git failure.
- **A command moves the notes already kept apart:** `pnpm cli memory move-worktrees [--dry-run] [--agent <id>] [--only <x>]... [--skip <x>]... [--memory <dir>]`. `<x>` is an agent, a folder name, `agent/folder` or a worktree path. A name that matches nothing stops the command before it writes, so a typo cannot move what the human meant to hold back. The server does not move notes by itself.
- **A worktree that is gone** is known by its path alone, `<repo>/.claude/worktrees/<name>` or `<repo>/data/worktrees/<name>`, and moves only when `<repo>` is a git repo. The output marks each such source, since the path can name the wrong repo: the server keeps the task worktrees of every repo in its own `data/worktrees`. A folder still at such a path that is no longer a git worktree is listed as skipped.
- **Nothing is lost.** The affected folders, sources and targets, are copied to `<memory dir>.backup-<timestamp>` before the first write. A source folder is removed only after its notes read back from the repo's folder. A folder holding something a rewrite would drop (a line that is not a note, unknown frontmatter, a file that is not a topic) is skipped.
- **Merging.** Topics of the same name merge. The same line is written once; one text with two different `msg:` tags is kept twice. The repo's description wins and the others are printed. A topic holds 30 notes: the rest go to `<name>-2`, `<name>-3`, and the repo's own lines stay where they are. An agent over 40 topics is only reported.
- **A repo keeps its folder.** A project folder is found by its `.path` first: the plain folder when that is the repo's, else any folder of the agent whose `.path` is the repo (the first in sorted order). Only with none does the repo take the plain name, or `<name>-<hex>` when another holds it. So a folder with a hash suffix is still read after the plain name becomes free, and no folder is renamed.
- **The move writes where the dry run said, or not at all.** The repo's folders take their names before any source is removed. A repo whose folder or topics differ from what the plan read is not written, and its sources are kept.
- **A second folder of one repo**, such as one a run cut short left, is listed as skipped: its notes are not read, and nothing merges them.

## Consequences

- Notes saved in a worktree are the repo's, and outlive the worktree.
- Until the command moves them, the notes in worktree folders are in no prompt. That includes folders held back with `--skip` or skipped by the command.
- `forget` refuses a text kept under two tags, since two notes contain it. Edit the topic file to drop one.
- A moved note has a new id, so a change that waits on it ([ADR 0169](0169-outside-memory-changes-human-confirms.md)) is marked `stale` at Confirm. The command counts these changes.
- A repo that once had a hash suffix keeps it.
- The command takes no lock, so the server must be stopped while it runs.
- Looking up a project folder now runs `git`.
- `memory --claude <path>` and `GET /api/memory/claude?path=` still read the path they are given.
