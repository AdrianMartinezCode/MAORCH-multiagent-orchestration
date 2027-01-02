# E11: Channels on both stacks

Part of [one core, two stacks](README.md) ([ADR 0223](../../decisions/0223-one-core-two-stacks.md)). Needs [E6](e6-open-stack.md), [E9](e9-aws-stack.md) and the channels work.

Team and workflow channels are [separate work](README.md#channels), with its own design. This epic only carries what that work has built by then to both stacks.

## Goal

The channels behave the same on SQLite, on the open stack and on the AWS stack.

## What is out

- Any design of channels: what they are, who reads them, what wakes an agent, what the page shows.
- Any part of channels that the separate work has not built.

## Files and ports likely touched

The paths depend on what the channels work builds: read its code and ADR first. Expected:

- A storage port for what it stores, if it has none yet, with contract cases in `test/support/` that pass on SQLite first.
- Its adapters in `src/adapters/out/postgres/` and `src/adapters/out/dynamodb/`, or under its feature folder in `src/features/`.
- The stack files in `src/main/`, and `test/stacks/`.

## What earlier epics must answer first

- The channels work: its ports, its transactions, and what it writes in a turn's end. Count them.
- The order agreed with E3 and E5: whether channel posts are already in the port of the turn and in its limit of 20.
- E9: how a count or a list that needs a join becomes a read copy.

## Done

- The contract cases of the channel port pass on SQLite, Postgres and ExtendDB.
- The batch of E6 has a scripted case with a channel, with the same result on each stack.
- `pnpm check` needs no Docker.

## Risks

- A post that reaches many readers may not fit one DynamoDB transaction.
- Counts of pending messages are costly to keep exact on DynamoDB.
- If the channels work is not built when E9 ends, this epic waits. Nothing else waits for it.

## Open questions

- Which stores the channels have by then.
- Whether a turn's post is one of its 20 changes.
