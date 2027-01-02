# infra

Both stacks on your machine, in Docker, and today's server in a container ([E2](../docs/plan/infrastructure/e2-containers-baseline.md), [ADR 0225](../docs/decisions/0225-one-core-two-stacks.md)). Nothing uses the products yet.

**Nothing here ever contacts real AWS.** The AWS stack is local stand-ins only. No file reads `~/.aws` or `AWS_*` of your machine, mounts a credential or names an AWS endpoint, and every key in this folder is a local dummy.

## Files

| File | What it is |
|---|---|
| `compose.open.yaml` | Open stack: Postgres, NATS, Garage |
| `compose.aws.yaml` | AWS stack: ExtendDB (DynamoDB), ElasticMQ (SQS), NATS, Garage (S3) |
| `elasticmq.conf`, `garage.toml` | Their settings |
| `compose.server.yaml`, `server.Dockerfile` | Today's server in a container |
| `server.Dockerfile.dockerignore` | What goes into the server image: a new top-level folder the server needs has to be added |

## Start, stop, delete

| | Start | Stop, keeping the data | Stop and delete the data |
|---|---|---|---|
| Open stack | `pnpm infra:open` | `pnpm infra:down` | `docker compose -f infra/compose.open.yaml down -v` |
| AWS stack | `pnpm infra:aws` | `pnpm infra:down` | `docker compose -f infra/compose.aws.yaml down -v` |
| Server | `pnpm infra:server` | `docker compose -f infra/compose.server.yaml down` | `docker compose -f infra/compose.server.yaml down -v` |

`pnpm infra:down` stops both product stacks and leaves the server running. ElasticMQ keeps its queues in memory, so a stop loses them.

## Ports

All on `127.0.0.1` only. Change one with the variable beside it, set in the shell that starts the stack.

| Product | Open stack | AWS stack |
|---|---|---|
| Postgres | 5432 `MAORCH_OPEN_POSTGRES_PORT` | |
| ExtendDB | | 18080 `MAORCH_AWS_EXTENDDB_PORT` |
| ElasticMQ | | 9324 `MAORCH_AWS_ELASTICMQ_PORT` |
| NATS | 4222 `MAORCH_OPEN_NATS_PORT` | 4223 `MAORCH_AWS_NATS_PORT` |
| NATS monitoring | 8222 `MAORCH_OPEN_NATS_MONITOR_PORT` | 8223 `MAORCH_AWS_NATS_MONITOR_PORT` |
| Garage | 3900 `MAORCH_OPEN_GARAGE_PORT` | 3910 `MAORCH_AWS_GARAGE_PORT` |

The server listens on 7877 (`MAORCH_SERVER_PORT`). Its container uses host networking, so it reaches every port of this machine, a server on 7777 included. On Docker Desktop host networking has to be turned on in the settings.

ExtendDB has no login: never publish its port anywhere else.

## The server

Its page's URL, with the token of this start:

```sh
docker compose -f infra/compose.server.yaml exec server cat data/url
```

The database, memory notes and worktrees are in the volume `server-data`; Claude's sessions are in `claude-home`. The host's `data/` is never mounted.

The browser tools do not work in this image, since it has no Chromium.

## Login test

Done by you, by hand, and for your own use only. The token is never written to a file, an image or a log, so do not put it in `.env` or a script.

1. `claude setup-token`.
2. Export the result as `CLAUDE_CODE_OAUTH_TOKEN` in your shell, without leaving it in the shell history (`read -rs CLAUDE_CODE_OAUTH_TOKEN`, paste, then `export CLAUDE_CODE_OAUTH_TOKEN`).
3. Stop the server (`docker compose -f infra/compose.server.yaml down`). Two servers must never run on the volume at once.
4. Start it with the token, then run one turn from its page:

   ```sh
   docker compose -f infra/compose.server.yaml run --rm \
     -e CLAUDE_CODE_OAUTH_TOKEN server serve --port 7877
   ```

5. Stop it with Ctrl-C and `unset CLAUDE_CODE_OAUTH_TOKEN`.

## Baseline

`pnpm infra:baseline <load|claim|agents|commit|largest|changes>` takes the numbers of today's server; the top of `scripts/infra-baseline.ts` lists the options. It needs no Docker.

## Tried on

Docker 29.3.1 with Compose 5.1.1, native in WSL 2, not Docker Desktop, on 2027-01-02:

- Both product stacks came up healthy on the first start, and `down -v` left nothing behind.
- With the real AWS SDK against the emulators: one of 50 simultaneous conditional claims won, a transaction of 100 items passed and one of 101 was refused, and an old claim number was refused. ElasticMQ and Garage gave back what was put in.
- The server image took 8 to 11 minutes to build on a busy machine and takes 2.26 GB of disk. The server answered its page on port 7877, also after a restart on the same volume, with 170 to 360 MB of memory while idle.
