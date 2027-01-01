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
- **Keys.** A repo folder that had a hash suffix only because a worktree folder held the plain name gets the plain name once that folder is gone. The rename comes right after each repo's notes are moved, before another repo can take the freed name, and again at the start of every run that is not a dry run, so a run cut short between a removal and its rename is repaired. The folders of removed worktrees are not renamed.

## Consequences

- Notes saved in a worktree are the repo's, and outlive the worktree.
- Until the command moves them, the notes in worktree folders are in no prompt. That includes folders held back with `--skip` or skipped by the command.
- `forget` refuses a text kept under two tags, since two notes contain it. Edit the topic file to drop one.
- A moved note, and every note of a renamed folder, has a new id, so a change that waits on it ([ADR 0169](0169-outside-memory-changes-human-confirms.md)) is marked `stale` at Confirm. The command lists the renames and counts these changes.
- The command takes no lock, so the server must be stopped while it runs.
- Looking up a project folder now runs `git`.
- `memory --claude <path>` and `GET /api/memory/claude?path=` still read the path they are given.
