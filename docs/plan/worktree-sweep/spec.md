## Approval (the human, all recommendations taken)
1. Sweep is off until `--sweep-worktrees` is added to `serve`; that flag authorises the server to push and open PRs without asking each time.
2. Grace: 3 days after the task tree last changed; 14 days if this database does not know the task.
3. Draft PRs, at most 5 open sweep PRs per repo; the rest wait.
4. Uncommitted real edits: keep the worktree and report.
5. Timed-out or stalled (`kept`) tasks: keep the worktree, still open a PR for its commits.
6. Commits also in one of the human's own unpushed local branches: keep, no PR.

Build notes (approved behaviour unchanged):
- `e988bc59` is contained in the local branch `agent/builder@task@t_93c87ae2` (tip `aba0497c`). None of its new test file is in main. It moves the instance listing off the agent details route because one `git rev-list` and `git status` per worktree froze the server for 10 to 19 s. Do not merge it. Read it (`git show`) before changing `instances.ts`: the sweep and dry run must not block the server event loop the same way with hundreds of worktrees (async git, bounded number of processes), and avoid needless conflicts with that branch. The final result must say whether it still applies on top of this work.
- "A closed PR counts as decided" must also hold when the PR's remote branch was deleted: do not push the same commits again or open a second PR. Remove the local copy only if the commits can still be confirmed on the remote at that moment (for example through the PR head ref `refs/pull/N/head` from `git ls-remote`); otherwise keep and report. Add a test.
- Budget: if money runs short the chain stops after piece 4.

---

# Spec: worktree and branch sweep

## Goal
Every worktree and `agent/*` branch agentbus made, in any repo its tasks used, ends up in one of three states: removed, because its commits are confirmed on the remote; in a pull request; or listed with the reason it stays. The server does this itself, and `pnpm cli worktrees` shows it first without changing anything.

## Causes (verified)
- Cleanup is manual only: the only caller is `src/adapters/cli/commands.ts:194`; ops can only suggest it (`agents/ops/workflows/server-health/checks/worktrees.md:9`).
- Real HEAD is not checked: `instances.ts:65` counts `HEAD..<w.branch>`, and that branch comes from the folder name (`worktree.ts:102`). Detached HEAD commits are lost after gc; a switched branch is forgotten.
- `ahead` compares with the workspace checkout: if it is on an unpushed branch holding the commits, it reads 0 ahead and prunes them while on no remote.
- Branches without a worktree are never seen: `instanceWorktrees` reads only folders (`worktree.ts:88`).

Other ways to lose or forget work:
- `git worktree remove` silently deletes ignored files: check before removal.
- Evals cleanup runs `branch -D` on whatever branch the trial worktree is on (`src/features/evals/adapters/workspaces.ts:85-97`): fixed in piece 1.
- A remote-tracking ref can outlive its deleted remote branch: ask `git ls-remote`, never local `origin/*`.
- `pnpm sandbox` shares `data/worktrees` with the live server but has its own database (`package.json:19`): sweep off by default; unknown tasks get a longer grace.
- `cli worktrees` ignores `--worktrees` (`cli-main.ts:316`): fixed in piece 4.
- A finished task's files are still used (`Continue <run folder>` of a bug hunt, a review of a builder's branch): holds below.
- A rescue PR that was closed must not be reopened: a closed PR counts as decided.
- `git fetch` can start gc, which prunes worktree data: fetch with `--no-auto-maintenance`.
- Stash is shared by the repo; not touched. Submodules and locked worktrees: `git worktree remove` without `--force` refuses; keep.

## Non-goals
No merging, force push, `git worktree prune`, new agent, page view or schema change. A static agent's own worktree (`data/worktrees/<agent>`) is reused, so only reported. Eval trial worktrees are only counted. `.claude/worktrees/*`, the human's checkouts and branches are never changed.

## Design
Tier T2 (ADRs, layer test, linters). Follows `instances.ts` (adapter that reads the store and runs git) and `startWatchdog` for the timer. Pure decisions in `core/domain`. No new port.

**What agentbus created** (by name, not database): a folder `<agent>@<thread>` directly in this server's worktrees folder; a local branch `agent/<agent>@<thread>`. If that branch is checked out anywhere else, keep. Any other branch an agent made inside a worktree is reported, not deleted.

**Which repos**: union of each worktree's `git rev-parse --git-common-dir` (works without a task row), the `workspace` of stored tasks, and agents' default workspaces. No code deletes task rows today. An item whose task is unknown to this database gets the longer grace.

**Holds: nothing is pushed or removed** when: any task in the item's whole task tree is not final, or the tree changed within the grace period; a message in its thread is queued or claimed; an open task's input names the folder or branch; the tree was started by `evals:*`.

**Kept folder, but commits still get a PR**: task is `kept`; uncommitted edits, or untracked files outside `runs/`; ignored files outside a fixed rebuildable list (`node_modules`, `dist`, `build`, `coverage`, `.venv`, `__pycache__`, tool caches). An untracked `runs/` is moved to `data/worktree-files/<folder>/` before removal.

**Outcome.** Both the worktree HEAD and its `agent/` branch tip must pass. First match wins:

| Commits are | Outcome |
|---|---|
| reachable from the live default branch | remove |
| landed by squash or rebase (below) | remove |
| on a live remote ref, with an open or closed PR | remove the local copy |
| the exact tip of a live remote branch, no PR | open the PR |
| inside a longer live remote branch, no PR | keep, report |
| contained in another agentbus tip | wait for that outer tip |
| contained in one of the human's local branches | keep, name the branch |
| on no remote | push, open the PR |

An item is never pushed and deleted in the same sweep; a later sweep must find the PR first. `git merge-base --independent` picks the outermost tips.

**Landed** (either proof): (1) GitHub lists a PR merged into the default branch whose head contains the tip; its merge commit must be in the live default branch, and the tip must not be newer than the merge. (2) At one commit on the default branch after the merge base, every file the tip changed has exactly the tip's blob and mode, or is absent if the tip deleted it. Not `git cherry` or patch ids (they ignore whitespace). A tip with no net change is kept.

**Pushing**: without force to `agentbus/<thread>-<sha7>` on the repo's own `origin`, with `gh --repo` set from that URL; never to the default branch. PR title is the tip commit subject. Body gives the agent (without plugin prefix), task id and commit count, never the task text. Before a push scan every outgoing commit's message, paths and added lines: known key formats, private keys, credentials in URLs or secret file names mean keep. Unless GitHub says the repo is private, a match with another known repo's folder name also means keep.

**Removing**: (1) mark the folder as being removed, so `ensureWorktree` refuses it and the turn is retried; (2) check holds, HEAD, status and `ls-remote` again; (3) move `runs/`; (4) `git worktree remove` without `--force`; (5) `git update-ref -d <branch> <expected sha>`, which fails if the branch moved. Any git or gh error, a timeout (60 s, no prompts), a shallow clone or no remote means keep, with the reason.

**When**: a sweep starts at server start, then hourly, asynchronously, one process at a time. No hook at task end. Each sweep removes at most 100 items per repo. CLI `--prune` takes the database lock, so it refuses while the server runs.

**Report**: each action and reason appended to `data/worktree-sweeps.jsonl` with deleted shas.

## Pieces (tests first in each; each leaves the repo green)
`sweep-facts.ts`, `sweep-plan.ts`, `sweep-apply.ts` separate reading, deciding, changing, so the dry run cannot reach code that deletes. `worktree-sweep.ts` holds the pure rules.

1. Data-loss fixes. `src/adapters/claude/instances.ts`: `ahead` counts commits reachable from the worktree HEAD or its branch, and `prunable` uses that. `src/features/evals/adapters/workspaces.ts`: delete only the branch `agent/<folder name>`.
2. Rules. `src/core/domain/worktree-sweep.ts`: name parsing, outcome, landed scan, secret and name scan, PR text.
3. Facts. `src/adapters/git/sweep-facts.ts`: async git and gh reads, with an injected `gh` command.
4. Plan and dry run. `src/adapters/git/sweep-plan.ts` (repos, holds, grouping), `commands.ts`, `cli-main.ts`. `pnpm cli worktrees` lists each item with outcome, reason and totals; `--json` works; it does not fetch.
5. Apply. `src/adapters/git/sweep-apply.ts`, plus the "being removed" set in `worktree.ts`.
6. Automation. `--sweep-worktrees` on `serve` through `cli-main.ts`, `run.ts`, `stack.ts`, stopped in `close`. `--prune` runs one sweep, `--report` prints the last one. Remove the old `prunable` and `removeInstance`.
7. Docs. ADR 0203 and its index line (main ends at 0201, an unmerged branch uses 0202; it extends 0051, 0116, 0117); worktree parts of `claude-code-agents.md`, `tasks-and-orchestrators.md`, `workflows.md`; the ops check; the hint in `web/src/components/Instances.tsx`. ADR draft: Context: cleanup was manual and trusted folder names. Decision: the server sweeps by real HEAD, deletes only what the live remote confirms, pushes unpushed work as draft PRs without a per-push approval. Consequences: the server writes to GitHub on its own, limited to new `agentbus/*` branches and PRs; some items stay until a human looks.

## Tests
Style of `test/worktrees-cli.test.ts` and `test/git.ts`: throwaway repos, local bare remote, fake `gh`. Run with `pnpm test <file>`.

- Piece 1: detached HEAD with its own commit and unmoved branch, when pruned, is kept. Eval trial worktree switched to another branch, when cleaned up, that branch still exists.
- Piece 2: squash commit with the same blobs is landed, also when main edits the file later. Whitespace-only difference, one file missing, or no net change: not landed. Key in an intermediate commit: keep. Plugin agent: PR text has no plugin name.
- Piece 3: remote branch deleted but still tracked locally: not on remote. gh fails: a merged item can still go, an unpushed one is kept.
- Piece 4: final task with an open sibling, or open task naming the branch: held. Chain of three tips: one PR planned. Branch without a worktree: listed. Dry run: refs, folders, remote unchanged.
- Piece 5: unpushed tip: first sweep opens one draft PR and removes nothing, next removes it. Closed PR: no new PR. Commit, edit or queued message after the plan: kept. Ignored `.env`: kept. Untracked `runs/`: moved. Rejected push or no remote: kept with reason. Five open sweep PRs: sixth waits.
- Piece 6: no flag: server never sweeps. Held database lock: `--prune` refuses.

## Done when
`pnpm check` passes including `test/layers.test.ts`, branch reviewed; dry run totals for this repo reported (`pnpm cli worktrees --agents <main checkout>/agents --db <main checkout>/data/agents.db`); nothing pushed; no sweep has run on a real repo.

## Risks
Commits an agent abandoned by resetting are only in the worktree reflog and go with it. A repo pre-push hook runs on push; if it fails or takes over 60 s, keep.
