# Channels: exact rules (draft)

Draft of 2027-01-02, checked against `main` at 18f7f72c.

An **instance** is an agent working on one task. A **channel** is a shared place where the instances of one piece of work post messages that all of them can read.

## Which channel a task has

1. A task whose agent leads a team opens a channel. It belongs to that task, its **owner**, and every task below it takes part. Two pieces of work of one team never share a channel.
2. A workflow shape has an optional `channel`: `own` gives each run its own channel, for the run's owner task and the tasks of its steps; `none` gives its steps no channel. Left out, the steps use the channel that the owner's task is in. `start` may override it. A run keeps the value it was started with.
3. A task takes part in the nearest channel above it, itself included. Only the owner of a run can be in more: also those of its open runs.
4. `channel: false` in `team.md` opens none for that team; in `agent.md` it keeps the agent out. Judges have it, since they must judge blind.
5. No task, no channel: plain conversations stay as they are.
6. Nothing is stored before the first post. When the owner's task or run ends, the channel takes no more posts. Nothing is deleted.

## Messages

- A **post** has a first line of at most 120 characters, which is its headline, and a body of at most 4,000.
- A **reply** belongs to a post. There is one level: a reply to a reply goes to the same post.
- A post is stored and visible at once, not at the end of the turn, because a turn can take many minutes. If the turn runs again, the same text from the same task is not stored twice.
- At most 30 posts and 60 replies for each task.

## Mentions

| Mention | Who |
|---|---|
| `@lead` | The instance that owns the channel |
| `@<agent>` | Every instance of that agent in the channel |
| `@<task id>` | That instance |
| `@all` | Every instance in the channel |

- The author is never a target. Mentions inside code are text.
- The answer to a post says whom each mention reached, and names a mention that reached nobody, for example because that task has ended. So the author can choose a direct message or a task instead.
- An unknown mention refuses the post and lists the valid ones.

## Pending messages

- For each instance, pending are the posts after its read position, without its own. An instance that starts late has the earlier posts pending.
- **Replies are never pending**, except a reply that mentions the instance: for its targets alone it is pending like a post.
- Mentions are kept as written and matched when an instance reads, so a builder that starts later still gets an `@builder`.
- One number for each instance and channel, the last message it was given, is the whole read state. Messages are given in their order.
- The author of a post sees how many new replies it has, as part of the pending line, and never their text. Otherwise a question asked in the channel would seem unanswered.

## When an instance reads

A **step** is a point where the server can add text for the agent: the start of a turn, and after each tool call of a running turn.

| State | What is added at the next step |
|---|---|
| A pending message mentions it | All its pending messages in full. They then count as read |
| 8 pending posts, or 6,000 characters of them | The same |
| Pending posts below that, at the start of a turn | The pending line: how many, and each headline with its author |
| Pending posts below that, inside a turn | The pending line, only when it has not been shown for these posts |
| Nothing pending | Nothing |

- One step adds at most 8,000 characters. The rest follows at the next step.
- A mention never interrupts a tool call, never starts a turn and never opens an ended task again. Urgent things stay with `send_message`, which does not change.
- The read position is stored when the turn commits. A turn that is run again gets its messages again.
- Channel text is data from a colleague, framed with author, task and time. It cannot approve anything.
- A post from a tainted thread is marked, and it taints the thread of whoever gets its full text. Otherwise the channel would be a way around the gate.

## The tool

One tool, `channel`, with an `action`: `post`, `reply`, `read` (the pending posts, now) and `thread` (a post with its replies). `channel` names the channel, and is needed only by an instance that is in more than one. It is offered only in a turn whose task has a channel.

## Subagents

A subagent never reads, never posts and does not know that channels exist:

- the tool is not in its list, also when it inherits the tools of its agent;
- a call from one is answered as an unknown tool;
- nothing is added to a step of a subagent;
- the texts given to an agent never tell it to pass the channel on.

## How it fits the code

- **Inside a turn, `claude-sdk`:** a `PostToolUse` hook answers with `additionalContext`. The hook's input has `agent_id` only for a subagent's call, so those get nothing. A `Stop` hook adds a mention that came while the agent was finishing, at most twice in a turn. Every agent of this repo uses this runner.
- **Inside a turn, `native`:** the text is added to the last tool result of a round.
- **Other runners** (`claude-cli`, `antigravity-cli`, `code`): only at the start of a turn.
- **At the start of a turn, all runners:** the `now` part of `TurnBlocks`, which reaches resumed sessions too.
- **Posts** are written by the tool at once. The open turn holds the new read position, and the commit of the turn writes it.
- **Subagents:** `/mcp` cannot tell who calls, but the `PreToolUse` hook can, and refuses. The tool is taken out of a subagent's list with `disallowedTools` in its definition.
- **Taint:** `Task.tainted` is the mark of a task's thread, never taken away once set.
- **Steps of a run:** `TaskPlaceReader.placesOf` names the run of a task. A step's task has the run's owner task above it.
- A feature module `src/features/channels/` holds all of it; the core gets only the seams it lacks.

## Epics

| # | Epic | Team |
|---|---|---|
| C0 | These rules checked by an independent reader, ADR | `architect` |
| C1 | Domain and store: channels, posts, replies, mentions, read positions, membership | `team:dev` |
| C2 | The tool, gate rules, `channel:` in `agent.md` and `team.md`, subagents kept out | `team:dev` |
| C3 | Delivery at each step, for every runner | `team:dev` |
| C4 | `channel` on workflow shapes and runs | `team:dev` |
| C5 | Prompts and a shared skill: what to post, whom to mention, when to send a direct message | `team:dev` |
| C6 | The channel on the page, and a CLI command to read it | `team:ui` |
| C7 | Real runs in a sandbox, turns and cost beside runs without a channel, guides, live update | `team:evals`, `team:dev` |

C1 is first. C2 and C4 need C1, C3 needs C2, C5 needs C3. C6 needs only C1.
