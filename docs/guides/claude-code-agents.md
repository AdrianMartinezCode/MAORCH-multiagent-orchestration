# Claude Code agents

An agent with `runner: claude-cli` or `runner: claude-sdk` runs Claude Code instead of a catalog model. Each message it gets runs one headless Claude Code turn in its own git worktree, and every tool call it makes (Bash, edits, web, subagents) passes the same gate as any other agent ([ADR 0008](../decisions/0008-claude-code-headless.md), [ADR 0021](../decisions/0021-gate-hook-turn-tokens.md)). A denied call shows as `denied by bash_allowed` (and so on) in `log` and on the page.

Two runner kinds exist ([ADR 0081](../decisions/0081-runner-registry.md); the older `route: claude-code` plus `runner: cli | sdk` still loads):

| `runner:` | How it runs | Gate |
| --- | --- | --- |
| `claude-cli` | `claude -p`, resumed per thread | An HTTP `PreToolUse` hook calling the server |
| `claude-sdk` | The Claude Agent SDK `query()` in-process ([ADR 0068](../decisions/0068-agent-sdk-runner.md)) | An in-process `PreToolUse` callback; `maxBudgetUsd` from the task |

Every agent in `agents/` uses the SDK runner.

## Requirements

- Claude Code installed and logged in (`claude` on the PATH). These agents run on your Claude subscription, not on OpenRouter.
- A git repo to work in. The agents in `agents/` default to this repo (`workspace: .`), and a task may name any git repo under your home folder (`workspaces: ["~"]`, [ADR 0073](../decisions/0073-task-workspace.md)).

Then hand one a job:

```sh
pnpm cli serve
pnpm cli send debugger "pnpm test fails in test/store.test.ts; find out why"
```

`run` works too: it starts the same server on a free port so Claude can reach the gate.

## Worktrees

The agent never edits your checkout. The runner creates a worktree on first use and the agent's edit tools work only inside it:

| Agent kind | Worktree | Branch |
| --- | --- | --- |
| `static` | `data/worktrees/<agent>` | `agent/<agent>` |
| `instantiated` | `data/worktrees/<agent>@<thread>` | `agent/<agent>@<thread>` |
| A task with a `workspace` | one worktree per task in that repo ([ADR 0073](../decisions/0073-task-workspace.md)) | |

Review or merge those branches yourself, or let the sweep remove what is merged and open draft pull requests for the rest.

### Sweeping worktrees and branches

The sweep takes each instance worktree (`<agent>@<thread>`, a task's included), `agent/<agent>@<thread>` branch and loose agent branch, in every repo of a worktree, a stored task or an agent's `workspace`, and removes it, opens a pull request for its commits, or keeps it and says why ([ADR 0203](../decisions/0203-worktree-and-branch-sweep.md), [ADR 0205](../decisions/0205-sweep-gaps-before-switching-on.md)). A loose agent branch is one an agent made itself, `agent/<agent>-…` or `agent/<agent>/…` for a known agent.

> **A sweep pushes and opens draft pull requests without asking.** It is off until you ask for it, with `serve --sweep-worktrees` or `worktrees --prune`.

| Command | What it does |
| --- | --- |
| `pnpm cli serve --sweep-worktrees` | One sweep at start, without delaying the start, then one an hour. A tick is skipped while a sweep runs. `run` ignores the flag, and with `--db :memory:` nothing is swept. |
| `pnpm cli worktrees` | Dry run: each item, what would happen to it (`remove`, `open-pr`, `push-pr`, `wait`, `keep`), why, and totals. It never fetches and does not write the database, so it may answer `a fetch is needed`. `--json` prints the whole plan. |
| `pnpm cli worktrees --prune` | One sweep now. Refused while a server holds the database. |
| `pnpm cli worktrees --report` | The last sweep that wrote lines. |

Pass the server's `--db` and `--worktrees` to these commands if it has its own. Beside the database, a sweep appends what it did, with the deleted shas, to `worktree-sweeps.jsonl`, and moves the untracked or ignored `runs/` and `data/browser/` (screenshots of e2e runs) of a worktree it removes to `worktree-files/<folder>/`, which is never trimmed.

**What happens to commits.** Both the worktree's HEAD and its `agent/` branch (a loose branch has only its tip) are checked, against what `origin` has now. The first row that matches wins:

| The commit | Outcome |
| --- | --- |
| is on the default branch, or landed there by squash or rebase | removed |
| is in an open, merged or closed pull request | removed if still on the remote, else kept |
| changes nothing against the default branch | kept |
| is the tip of a remote branch, with no pull request | a draft pull request |
| is inside a longer remote branch, with no pull request | kept |
| is held by another worktree's or `agent/` branch's commit | waits for that one |
| is in another local branch | kept, no pull request |
| is on no remote, and a push of it would also publish a commit that counts as a held item's (Holds, below) | waits until that hold ends |
| is on no remote | pushed, and a draft pull request |

"Another local branch" is any the sweep does not take: yours, one an agent made outside `agent/`, such as `claude/*`, a static agent's `agent/<agent>`, and an `agent/` branch that names no known agent. A closed pull request counts as decided: its commits are never pushed again.

**Bug hunts.** Unless GitHub says the repo is private, nothing a bug hunt made is pushed or given a pull request, so that reproductions of unfixed bugs stay local. A commit is kept when a task in the item's task tree went to team `bughunt`, `bughunt-lead` or `bug-crawler` or was asked for by one of those two agents, when an input in the tree starts with `Workflow: bug-hunt`, names a `bughunt/` path or asks to reproduce or refute bug reports, or when the database does not know the task or thread. So is a commit that holds such work of another item, or of any `agent/*` branch not named `agent/<agent>@<thread>`, and therefore every loose branch's unpushed commits. The wording check is a heuristic: a request in other words, outside the team, gets past it.

**Pushing.** Without force, to `agentbus/<task id or thread>-<sha7>` on the repo's `origin`, also when the commit is already the tip of another remote branch. The pull request has the commit's subject as title and names the agent (without its plugin), the task, thread or loose branch, and the number of commits, never the task's text. Nothing is pushed if a new commit holds a known key or token format, a private key, a password in a URL, a token as a URL's user (20 or more characters with letters and digits) or a secret file, or, unless GitHub says the repo is private, the folder name of another repo the sweep knows. A name that a file on the live default branch already holds as a whole word does not count. A URL with a password passes only on a host reserved for examples (`example.com`, `.example`, `.invalid`), or when it tests a URL check (user `localhost` or `127.0.0.1`, a port or one letter as the password). See [ADR 0204](../decisions/0204-sweep-scan-fewer-false-alarms.md). The push runs in the repo's main checkout (in the git dir when there is none), so the `pre-push` hook there runs, on that checkout's files; the item is kept if it fails, if the `core.hooksPath` folder is missing there, or if only the item's worktree has the hook ([ADR 0208](../decisions/0208-sweep-push-runs-hooks.md)).

**Holds.** Nothing is pushed or removed while a task in the item's task tree is not final, a message in its thread is queued or claimed, an open task's input names the folder or branch, or the tree was started by `evals:*`. It also waits 3 days after the task tree last changed, or 14 days after the last write when the database has no task for the item (a chat thread's worktree included). A hold covers the item's commits too: another item built on them is not pushed until the hold ends, takes no pull request slot meanwhile, and its reason names the held item. This is checked again right before each push. Commits already on the remote hold nothing back, nor do commits reached by another local branch (above) that no item's or static agent's worktree has checked out: a worktree starts at the workspace's HEAD, pushed or not, and a held commit that someone merged into such a branch no longer blocks. A branch checked out in one of those worktrees may be the agent's own, so its commits stay the held item's. Two cases are not covered: a side branch that an agent made and then switched away from counts as any other local branch, so an item built on its commits can publish them during the hold; and an unpushed commit that only the workspace's detached HEAD reaches counts as the held item's, so items started there wait too.

**Kept worktrees.** The folder and branch stay, though their commits can still get a pull request, when the task timed out or stalled, the worktree is locked, it has uncommitted changes or untracked files outside `runs/` and `data/browser/`, or ignored files other than rebuildable ones (`node_modules`, `dist`, `build`, `coverage`, `.venv`, tool caches, and anything below `__pycache__`, `.pytest_cache`, `.mypy_cache` or `.ruff_cache`) and `data/browser/`. Anything else under `data/` keeps the folder. Also kept: a shallow clone, a repo with no `origin`, and anything a `git` or `gh` error leaves in doubt. Without a working `gh`, only commits on the default branch, or landed there, can go and nothing is pushed. A static agent's worktree is only listed, and eval trial worktrees are only counted. A commit is removed only when it, or what it changed, is on the remote, and no item is pushed and removed in the same sweep.

**Limits.**

- At most 5 sweep pull requests open per repo, and 100 removals per repo in one sweep; the rest wait. A slot is free again once a pull request is merged or closed.
- A commit that was tried and got no pull request is marked `noPr` in the report and remembered in `worktree-no-pr.json` beside the database. Commits not yet tried get slots first, then the longest-ago failure.
- One `git worktree remove` has 10 minutes. If it is killed, the sweep restores the worktree's `.git` file and missing tracked files and reports the item kept, cut short; ignored files may be gone. A folder it cannot restore is reported `half removed` with its path. A server or machine that dies during a removal is not repaired.
- The lock is per database. A server on another database that shares the worktrees folder does not stop `--prune`.
- `worktree-sweeps.jsonl` gets a line for every item on every sweep and is never trimmed.
- Commits an agent dropped with a reset are only in the worktree's reflog and go with the worktree.

## Frontmatter

| Field | Meaning |
| --- | --- |
| `workspace` | The repo to work in. Required unless `workspaces` is set. |
| `workspaces` | Repos a task may name with `create_task(…, workspace)`. |
| `runner` | `claude-cli` or `claude-sdk`. Keys for native agents (`tags`) are an error here. |
| `bash` | Allowed command prefixes. Chained or piped commands are denied. |
| `model` | Optional Claude model: an alias (`opus`, `sonnet`, `haiku`, `fable`) or a full id. See [Models](#models). |
| `fallback_model` | Optional: a model or a list, tried in order when `model` is overloaded or unavailable ([ADR 0178](../decisions/0178-claude-5-6-and-fallback-models.md)). |
| `effort` | Optional: `low`, `medium`, `high`, `xhigh` or `max` ([ADR 0047](../decisions/0047-claude-effort.md)). Unset uses Claude Code's default, `medium` on Opus 5.6 and Sonnet 5.6. |
| `subagents` | `true` allows Claude's own subagent tool; a list of names loads the agent's subagents from `agents/<agent>/subagents/*.md` and allows only those (SDK runner only, [ADR 0069](../decisions/0069-agent-owned-subagents-researcher.md)). A subagent's tool calls pass the same gate. |
| `web` | `true` allows WebSearch and WebFetch. |
| `max_budget_usd`, `max_concurrent_tasks` | Limits for task runs ([ADR 0067](../decisions/0067-delegation-guards.md)). |

[Adding an agent](adding-an-agent.md) lists every field with the gate fact it becomes.

## Models

An alias means whatever the `claude` binary says it does. With the pinned SDK (0.3.357):

| Alias | Model |
| --- | --- |
| `opus` | `claude-opus-5-6` |
| `sonnet` | `claude-sonnet-5-6` |
| `haiku` | `claude-haiku-5-5` |
| `fable` | `claude-fable-5-2` |

- `claude-sdk` agents use the binary bundled with `@anthropic-ai/claude-agent-sdk`, so updating that package moves the aliases. `claude-cli` agents use the installed `claude`, which `claude update` moves.
- To stay on one model, name its full id, for example `model: claude-opus-5-5`. Opus 5.6 needs 30-day data retention, so an account under zero data retention needs this.
- Each turn's metrics show the model that answered. When a model refuses a request and no other takes over, the turn fails with the reason and is not retried.

## The researcher

`agents/researcher` is a standalone web researcher run by the server, with two subagents of its own: `research-worker` (searches and reads) and `citation-checker` (checks the cited report). It takes tasks from other agents and from outside Claude sessions, under a $3 cap per task and two runs at once. See [Tasks and outside sessions](tasks-and-orchestrators.md).
