# 0207. The sweep keeps a worktree in use and can undo a removal

Status: accepted (2026-12-31)

Extends [0203](0203-worktree-and-branch-sweep.md), [0204](0204-sweep-scan-fewer-false-alarms.md) and [0205](0205-sweep-gaps-before-switching-on.md). It replaces one consequence of 0205: a server that dies during a removal is now repaired.

## Context

Before `serve --sweep-worktrees` is switched on, the sweep must not remove a worktree someone is working in, and a wrong removal must be cheap to undo. The database alone does not show that: a person, or a process left running, can use a folder that no task holds.

## Decision

**In use means keep.** A folder stays when a live process has its working directory, an open or mapped file, or a path on its command line inside it (Linux `/proc`), or when a file or folder in it has a modification or change time in the last 24 hours. git's own files, `node_modules`, `.venv` and tool caches are not looked at for the 24 hours. Whatever cannot be told keeps the folder: a platform with no `/proc`, an unreadable folder, or a process of this user that cannot be inspected. The exceptions are `systemd`, `(sd-pam)`, `ssh-agent`, `gpg-agent`, `fusermount`, `fusermount3`, `sshd`, `sshd-session`, `gnome-keyring-d` and zombies, without which one ssh agent or SSH login would keep every folder. Their command line and mounts are still read, and keep a folder they name.

**Mounts count too.** A container shows its own paths, and another user's process cannot be inspected, but every process's `/proc/<pid>/mountinfo` can be read. A folder stays when a mount there has its root in the folder, on the folder's filesystem (found through the sweep's own mount table), or its mount point in it. A mount of a folder above it does not count, as every process has `/`. The plan and the report say how many processes of other users could not be inspected.

**Also kept:** an unfinished merge, cherry-pick, revert, rebase or bisect; refs under `refs/worktree/` or `refs/rewritten/`; a branch a rebase or bisect in any worktree works on, or that a stopped `rebase --update-refs` will move; a `.env` file or a repository of its own under `build/`, `dist/` or `coverage/`.

**A missing folder keeps.** A registered worktree whose folder is not there (moved by hand, a drive not mounted) keeps git's record and its branch: its HEAD reflog, `refs/worktree/` refs and unfinished work cannot be read. Its commits can still be pushed. Its thread gets no new worktree until a person brings the folder back or runs `git worktree prune`.

**A write starts the grace period again.** The last write of the branch or folder (folder, reflog and ref file times, commit times) counts for every item, also one whose task the database knows, so that a restored branch is not deleted at the next sweep.

**Deleted commits are saved for 30 days.** Before a branch or a detached HEAD goes, its commit, and the commits only its reflog or the worktree's HEAD reflog holds, are written under `refs/agentbus/swept/<date>/<name>/<sha>` and read back. Nothing is deleted when that fails. `worktrees --restore <name>` (a branch, a folder or a saved ref) puts the branch back, only where there is none. A sweep deletes a ref older than 30 days only when it is the sweep's own: its own tag on a commit, a name that matches the tag's date, name and sha, and unchanged since it was read.

**A first sweep removes at most 10 per repository**, later ones 100. "First" lasts until the report holds a `removed` line for that repository: a sweep that removed nothing there showed the human nothing to check.

**Removals are marked, repaired and one at a time.** While a folder is removed, a marker `.removing-<folder>.json` in the worktrees folder makes every turn, in any process, refuse it. It holds the writer's pid and start time (boot id and start ticks), so that a reused pid does not look alive; the reader's own pid counts as dead for a folder it is not removing. A marker of a dead process makes the next sweep, or the next turn for that folder, repair the `.git` file and restore missing tracked files, writing over none. A sweep that cuts a removal short and cannot restore the folder, which git still records, leaves the marker naming no writer, for the same repair. A sweep takes a SQLite lock, `agentbus-sweep.lock` in the repository's git dir, before it changes that repository; another sweep keeps every item it would push or remove there.

**A file is restored whole or not at all.** On a full disk git can leave a file empty or short, and a file that is only there would pass as restored and be committed by the next turn. So the missing files are checked out into a folder `.restore-*` next to the worktree, read back there (as written, or as git would add them, for line endings and filters) and hard linked into place, which never replaces anything and writes no content. `.gitattributes` files come back first. Any error, of the checkout, of that check or of a link, is a failed restore: the marker stays, turns are refused and the sweep reports the folder half removed. The next try starts again from what is missing, so no short file has to be told from a person's edit: a restore leaves none. A file that is there, whatever it holds, is left alone and does not make the restore fail.

## What each deletion loses and proves

**The worktree folder** (`git worktree remove`, no `--force`). Deletes its files, the rebuildable ignored ones too, and the worktree's git dir: index, HEAD, reflog, `config.worktree` and other per-worktree state. Proved in this order:

1. A live read of `origin`, with the objects fetched, shows every tip on the default branch, landed there, or on the remote and in a pull request **in any state**: open and closed ones count, not only merged ones.
2. The saved refs are written and read back.
3. The removal marker is set.
4. No file changed in the last 24 hours.
5. git still lists the worktree, with the same HEAD and branch.
6. Its status shows no change, untracked or non-rebuildable ignored file, and no lock.
7. No rebase or bisect works on the branch, and no process uses the folder.
8. The database shows no hold (the last read). git itself then refuses changed or untracked files, locks and submodules.

**The branch ref** (`git update-ref -d` with the expected sha), and its reflog. Proved: tip and reflog commits saved, checked out in no other worktree, no hold, sha unchanged. A loose branch with no folder skips the in-use and recent-change checks, as no folder is removed and its commit is saved.

**Saved refs** after 30 days, as above.

**Moved files.** `runs/` and `data/browser/` are renamed into `data/worktree-files/`, never over an entry already there. The planned moves are written to the removal marker before the first one. They are moved back, never over what is there (into a folder that is there again goes only what it lacks), when moving them out fails part way, when the removal fails and the folder is still whole, or when the repair of a killed removal finds it still registered. What cannot go back stays in `data/worktree-files/`. When the sweep itself cannot move all of them back, the item is kept, its report line says in `movedTo` where they are, and the marker stays, naming no writer, so that the next sweep or turn tries again. While a folder has a marker, no sweep removes it. While a `git worktree remove` of the folder still runs (a server killed alone), nothing is repaired.

## Consequences: what can still be lost or missed

Between reading the status and git's removal (process scan, database read, file moves):

- A new ignored file is deleted.
- A new commit on a detached HEAD becomes unreachable; `git fsck` finds it until git prunes it.
- A process started after the scan is not seen.
- A checkout of the branch between the last read and its deletion leaves that worktree on an unborn branch; `--restore` brings the branch back.

With the folder:

- A file edited by hand in an ignored `build/`, `dist/` or `coverage/`, other than `.env`, more than 24 hours ago is deleted.
- A `.env` or a repository in `node_modules`, `.venv` or a tool cache is deleted.
- A reflog commit that a tag or a stale remote-tracking ref also holds is not saved.

Use the in-use check does not see:

- Processes of other users and of root are seen only by their mounts and command line: a `sudo` server started with relative paths is not seen.
- A container that mounts a folder above the worktree (the repository, the home folder) and works in it, one with no running process, and one in another virtual machine (Docker Desktop).
- A file an SSH login itself holds open (`internal-sftp`), and any program that takes the name of an exception; a change in the last 24 hours still keeps the folder.
- What `/proc` does not show: Windows programs reaching the folder through `\\wsl$`, watchers with no file open, sockets.
- Command-line paths it cannot resolve: a chain of `cd` in a script, a bare symlink name, a symlinked path with spaces.

Saved refs:

- A clock jumped forward more than 30 days, or more than 30 days behind when saving, expires a ref early. A forged tag in the sweep's full form counts as the sweep's.
- After 30 days git may collect the original commits of squash and rebase merges.
- `git push --mirror` by hand would push the saved refs.
- Refs expire only in repositories a sweep still knows; elsewhere they stay.
- They are written before the last checks, so an item kept after all can leave refs that no report line names.
- `--restore` brings back the branch only, not the folder's files. The restored branch waits out its grace period again, then can be swept. Where the branch was still there, `--restore` writes nothing and no grace starts.

Removals cut short:

- A server stopped during a removal (systemd signals git too) can leave the folder half deleted. What is missing is tracked, rebuildable or moved aside, and the branch is not yet deleted. Rebuildable files are not restored and the item gets no report line. When git had already deleted the folder or dropped its record, moved files stay in `data/worktree-files/`; with the record left, the sweep keeps the missing folder.
- A tracked file deleted on purpose and not committed is recreated if a marker is left over.
- A repair that meets an error while moving back (no permission, a full disk) keeps the marker, and turns of that folder are refused until the move works. One that only finds something already there drops the marker: the files stay in `data/worktree-files/`, which the report line of a sweep that failed to move them names, and a killed removal has no line.
- A restore also fails, and keeps failing until a person acts, where the filesystem has no hard links, for a file name that is not UTF-8, and where something else stands where a tracked folder was.
- A restored file is not flushed to disk: a power loss right after a restore can still leave it empty.
- A restore killed half way leaves its `.restore-*` folder, which sweeps report as not a git worktree. It can be deleted.
- The server does nothing else while files are being restored.
- Where `/proc` does not give a start time, a marker whose process id was reused keeps the folder refused.
- The running git is found by its command line in Linux `/proc` only; elsewhere a repair can run while it still deletes.

Limits and locks:

- Any one removal ends the limit of 10, also when the sweep stopped right after it. Kept, waiting and opened pull request lines do not, nor does a half removed folder, which is reported as kept. Failed removals do not count against a limit.
- Older code ignores the lock and the marker, and SQLite locks may fail on network filesystems. A person's shell ignores the marker.

## Alternatives considered

- Trust the database alone: it knows nothing of a person or of a process left running.
- Ignore processes that cannot be inspected: any of them could be using the folder.
- Keep deleted commits for ever, or as branches: the first only grows, the second brings them back into the sweep and into every branch list.
- Restore straight into the worktree and check the files afterwards: a short file then stays, and a later try cannot tell it from a person's edit.
