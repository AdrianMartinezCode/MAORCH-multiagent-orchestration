# E9: AWS stack

Part of [one core, two stacks](README.md) ([ADR 0223](../../decisions/0223-one-core-two-stacks.md)). Needs [E5](e5-other-ports.md) and [E6](e6-open-stack.md). Firm: the human decided that the AWS stack uses DynamoDB.

## Goal

The server runs with all its data in DynamoDB, its wake-ups on ElasticMQ and its files through the S3 client, chosen by one file, and passes the same tests as the open stack.

## What is out

- [Real AWS](../../decisions/0223-one-core-two-stacks.md#never-real-aws): no account, endpoint or real credential. Only ExtendDB, ElasticMQ and Garage.
- ECS, and adapters for AWS login and secrets. Task containers are Docker on both stacks.
- An import of data from another stack.

## Files and ports likely touched

- `src/adapters/out/dynamodb/` (started in [E4](e4-thin-slice.md)): a repository or reader for each port of the database.
- `src/features/{evals,feedback,memory,workflows}/adapters/out/dynamodb/` (new), `src/features/adapter-types.ts`, `adapter-registry.ts`.
- `src/main/stack-aws.ts` (new), beside the stack files of E6.
- The SQS and S3 adapters of E4 and E6, and `infra/compose.aws.yaml`.
- `test/stacks/`.

Every AWS SDK client is built by the [endpoint guard](e4-thin-slice.md#the-endpoint-guard). Queries with joins become read copies (task trees, scorecards, totals), and `max_concurrent_tasks` needs a counter.

## Running beside E7 and E8

New adapters live in new folders, so they can be written at any time. No slice of this epic runs while a slice of [E7](e7-api-and-workers.md) or [E8](e8-task-containers.md) that has one of its files is open. The likely ones: `src/main/`, `src/adapters/in/cli/arguments.ts`, `package.json`, `CLAUDE.md`, `infra/`. A method that E7 or E8 adds to a database port gets its DynamoDB adapter from whichever epic merges second.

## What earlier epics must answer first

- E4: the list of read copies, the cost of the counter, and what had to leave a transaction.
- E5: every port of the database, and how a feature's rows and the core changes are written together.
- E6: the shape of a stack file, the feature slot for migrations, and the live events and files.

## Done

- The contract cases of every port pass on ExtendDB in `pnpm test:stacks`.
- The batch of E6 ends with the same tasks, results and events as on SQLite.
- The guard's cases pass for every client. `pnpm check` needs no Docker.

## Risks

- A transaction above 100 items or 4 MB: the adapter counts and refuses with a named error.
- Read copies can lag. A decision never rests on one: it rereads with a strong read.
- ExtendDB differs from DynamoDB. **Behaviour on real AWS stays unproven.**

## Open questions

- One table or several, for the data that E4 did not model.
- Who keeps the read copies up to date: the same write, or a process that follows.
