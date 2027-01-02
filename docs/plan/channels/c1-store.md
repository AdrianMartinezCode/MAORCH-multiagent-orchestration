# C1: domain and store

The rules are in [semantics.md](semantics.md). This epic builds everything that needs no agent, tool, prompt or page. Nothing on `main` changes its behaviour.

## Where

A new feature module `src/features/channels/`, by the [standards](../../standards/README.md), with `src/features/workflows/` as the pattern to copy. It is listed in `src/main/feature-list.ts`.

## Domain (pure, no I/O)

- `channel.ts`: a channel has an id and an owner, which is a task or a workflow run.
- `channel-message.ts`: id, channel, sequence number, the post it answers if it is a reply, the author's task and agent, text, `tainted`, time. `create` checks the limits. The headline is the first line of the text.
- `mention.ts`: reads the mentions of a text (`@lead`, `@all`, `@<agent id>`, `@<task id>`), leaving out code spans and fenced blocks, email addresses and the author. Agent ids may hold a dot (`audio.mixer`), but a full stop that ends a sentence is not part of one. `matches(mention, instance)`.
- `pending.ts`: from an instance, the messages after its read number and what it was already shown, says what the next step adds: nothing, the pending line, or messages in full, and the new numbers. All of the table "When an instance reads" is here, with its limits as named constants.
- `channel-text.ts`: the texts an agent reads: the pending line, messages in full, a thread. Each message is a quoted block with author, task and time, as `data-block.ts` of the workflows does it. Move that helper to a shared place instead of copying it.

## Store

Tables `channels`, `channel_messages`, `channel_reads`, in one migration with the next free number on `main`. The sequence number comes from the database and orders a channel. Nothing is ever deleted; triggers refuse it, as for workflow runs.

One port, `ports/out/channel.repository.ts`, with as few methods as the use cases need. Another session will write Postgres and DynamoDB adapters for it, so:

- each method is one whole step, such as "store this post with its mentions, opening the channel if it is the first", and none lends out a transaction;
- no method needs a join with tasks or runs;
- contract tests in `test/support/` run against the port, not the SQLite class.

## Use cases

| Use case | Does |
|---|---|
| `find-channels` | The channels a task takes part in, by rules 1 to 5, from ports of the core for tasks, teams and runs. Writes nothing. The workflow part (`own`, `none`) comes with C4 |
| `post-message` | Stores a post or a reply at once; opens the channel with the first post; refuses by limits, an ended owner, an unknown mention or post; stores the same text of the same task only once; answers whom each mention reaches now, and which reach nobody |
| `take-pending` | What the next step adds for an instance. Writes nothing; returns the new read number for the turn to keep |
| `save-read` | Writes the read number. Runs inside the caller's transaction. Never goes back |
| `read-thread` | A post with its replies |
| `list-messages` | The messages of a channel for people, in pages |

An event is published after a post is stored, for the page and for C3.

## Tests

- Every line of the table "When an instance reads", and both limits at their edge.
- Mentions: each kind, in code, in an email address, at the end of a sentence, unknown, of oneself, of an agent that starts later.
- A property test: for any order of posts, replies, mentions and steps, every post reaches every other instance at most once in full, nothing with a mention is left out, and the read number never goes back.
- Two tasks of one lead agent have two channels; a lead below another lead has its own.
- The migration on a copy of the schema before it, and run twice.

## Not in this epic

The tool, the gate, prompts, runners, the workflow parameter, the page.
