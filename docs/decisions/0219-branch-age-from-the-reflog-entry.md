# 0219. The sweep reads a branch's age from its last reflog entry

- Status: accepted
- Date: 2027-01-01

## Context

[0207](0207-sweep-in-use-and-reversible-removals.md), "A write starts the grace period again", counts the file time of a branch's reflog as a write. `git reflog expire`, which `git gc` runs, rewrites every reflog file. After a gc every branch looked written just now and was held, so in a repository where gc runs often the sweep removed nothing.

## Decision

This refines that paragraph of 0207. For the reflog the sweep takes the time in its last entry, not the file's time.

- The time is read at the end of the part of the line before its first tab, after the e-mail address. The name and the message can hold anything.
- No reflog file counts as 0, as before.
- A reflog that is empty or unreadable, or whose last line does not parse, counts by the file's time, as before. Unsure means kept.
- The times of the folder, of the loose ref file and of the commits count as before.

## Consequences

- Git's housekeeping no longer starts the grace period again.
- A commit made with a backdated committer date (`GIT_COMMITTER_DATE`) looks old by its reflog entry. The folder's time, the 24-hour file check and the undo refs still apply.
- A branch whose entries have all expired (after 90 days, by git's defaults) has an empty reflog, which the next expire rewrites again. Such a branch is still held as just written while gc runs more often than the grace period.
