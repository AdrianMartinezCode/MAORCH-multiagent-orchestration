# E7: `turn`, `model` and the engine

Same method as [E2](e2-task.md) to [E6](e6-gate.md). No behaviour change. The code standards decide; this file only says what goes where. This is the epic where a mistake loses messages or money: the slices are small and the order matters.

## The decisions that shape it

- **The engine runs; the entities decide.** What a turn is, what it cost and how a model is chosen are rules of `core/turn` and `core/model`. `core/engine` claims, runs, commits, retries and watches.
- **A chain and a router are ways to reach a model**, so they are implementations of `ModelGateway` and live in `adapters/out/models/`, over the gateways they combine. Their rules (which member next, what an error means, how long a model cools, which rule of a router matches) are pure and live in `core/model/domain`.
- **The steps of a turn are part of the turn.** `StepStore` and `TurnRepo` become one `TurnRepository`.
- **Announcing and listening are two ports.** `EventPublisher.publish` and `EventSubscriber.subscribe`; one object in `adapters/out/system` implements both.
- **The engine has use cases too**, for what an entry point or a runner asks of it: they have the same shape and the same names, in `core/engine/<use-case>/`.
- **A runner is given what a turn may do, not the whole server.** `ActContext` holds use cases, no repository. A tool that needs an entity asks its use case.
- **Waiting for a busy database stays outside the transaction.** `whenFree` wraps the call of a use case; no use case waits.

## `core/shared`

`caller.ts`, `all-of.ts`, `live-event.ts` (`LiveEvent`, `LiveEventBody`), `clock.ts`, `id.generator.ts`, `event.publisher.ts`, `event.subscriber.ts`. `Transactional` goes as its callers move to `UnitOfWork`, which exists already; the last ones are features (E8).

## `core/turn`

| New | From |
| --- | --- |
| `domain/model/turn.ts`: `TurnRecord`, `TurnStatus`, `TurnResult`, `TurnOutcome` | `store/turn.ts`, `domain/events.ts`, `ports/runner.ts` |
| `domain/model/turn-step.ts`, `tool-call.ts` (`ToolCall`, `ToolSpec`) | `domain/steps.ts`, `domain/tool.ts` |
| `domain/model/turn-metrics.ts`, `metrics-tracker.ts` | `domain/metrics.ts` |
| `domain/model/live-turn.ts`: `LiveTurn`, `trackLiveTurns`, `AgentRun`, `AgentState`, `stateAfter`, `shownState`, `runState` | `domain/events.ts` |
| `domain/model/subagent.ts`, `instance-metrics.ts` | `queries/subagents.ts`, `queries/instance-metrics.ts` |
| `domain/model/claude-session.ts`: `Session`, `SessionTotals` | `store/session.ts` |
| `domain/model/agent-activity.ts` | `store/agent-activity.ts` |
| `ports/out/`: `turn.repository`, `session.repository`, `turn.reader`, `agent.runner` | `StepStore` and `TurnRepo`, `SessionRepo`, `AgentDetailsQueries`, `ports/runner.ts` |
| `queries/`: `get-agent-activity`, `list-turn-steps`, `list-thread-subagents`, `list-subagent-runs`, `list-instance-metrics` | the routes |

## `core/model`

| New | From |
| --- | --- |
| `domain/model/models-config.ts`, `model-health.ts`, `model-error.ts` | `domain/models/*` |
| `domain/model/model-call.ts`: `ChatMessage`, `ModelRequest`, `ModelEvent`, `RouteContext`, `Usage`, `Served`, `Attempt` | `domain/turn.ts` |
| `domain/model/model-chain.ts` (order of the members, who is skipped, `estimateTokens`), `model-route.ts` (`ruleMatches`, `pickRoute`) | `app/models/{chain,router}.ts` |
| `ports/out/model.gateway.ts`, `model-gateway.factory.ts` (a gateway by configured name) | `ModelAdapter`, `ModelCatalog.get` |
| `ports/out/model-catalog.reader.ts`, `queries/get-model-catalog` | `ModelCatalog.view`, `kind` |

`adapters/out/models/`: the catalog, the chain, the router and the gateway of a missing key. The factory of one client (`ModelFactory` today) is a detail of that folder and of `adapters/out/openai`, not a port of the core.

## `core/engine`

| New | From |
| --- | --- |
| `dispatcher.process.ts`, `watchdog.process.ts` | `dispatcher.ts`, `watchdog.ts`, `task-timeout.ts` |
| `running-turn.registry.ts` | `CancelRegistry` |
| `open-turn.registry.ts`, `open-turn.ts` | `TurnRegistry` (`turns.ts`) |
| `entity-use-cases.ts` | what an entry point or a turn is given, from `act.ts` |
| `commit-turn/`, `release-turn/`, `cancel-thread/`, `stop-task/` | `commit.ts`, `runners/release.ts`, `cancel.ts` |
| `tool-call/`: the stages, the chain, one file per step; `run-tool-call` | `act.ts`, `chain/*`, `tools.ts`, `code-tool.ts`, `capability-tool.ts` |
| `runners/native.runner.ts`, `runners/code.runner.ts`, `turn-context.ts` | `loop.ts`, `runners/*`, `context.ts` |
| `when-free.ts` | the same |

`thread-context.ts` becomes `core/message/queries/get-thread-context`. What a stall is (`silent`, `unclaimed`, the resumes a task has used) is a pure rule over the messages and tasks the watchdog read, in `core/task/domain/model/task-stall.ts`.

The Claude and Antigravity runners stay in `adapters/out`, behind `AgentRunner`: they ask `commit-turn`, `release-turn`, `charge-task` and the session repository. The routes `/gate`, `/gate/antigravity` and the agentbus server for agents ask the open turns and the chain, and move to `adapters/in/http/turn/` and `adapters/in/mcp/turn/`. `cancel-task.route.ts` leaves the list of the layer test.

`plugins-env.ts` waits for E8, `metrics`, `log`, the database tab and `worktree` for E10.

## Slices

| # | Slice | After |
| --- | --- | --- |
| 0 | Moves and renames by script: `shared`, `emit` to `publish`, `Ids` to `IdGenerator`, the domain files | E6 |
| 1 | `core/model` and `adapters/out/models` | 0 |
| 2 | `core/turn`: repositories, reader, queries and their routes | 0 |
| 3 | `commit-turn`, `release-turn`, `cancel-thread`, the running and the open turns | 1, 2 |
| 4a | The tool-call chain: one file per step, a context of use cases | 3 |
| 4b | `run-tool-call`, `decide-tool-use` and the entry points of a turn's tools | 4a |
| 5 | The native, code, Claude and Antigravity runners | 4b |
| 6 | The dispatcher and the watchdog | 4b |

1 and 2 run in parallel, then 5 and 6.

## What a reviewer compares by hand

- One transaction per commit of a turn, with the same order inside: audit, messages, questions, steps, turn, `complete`, task changes, settling. Events only after it, questions before cancelled threads before messages.
- A turn that does not commit charges its cost once, sends nothing, and leaves its message released, failed or cancelled exactly as today.
- `whenFree` still covers each write it covers today, and no claim starts while such a write waits.
- An agent whose rules do not load keeps its messages with their attempts unchanged, and does not stop the others.
- A cancel between any two steps wins: before the run starts, while the model answers, before the commit.
- A stalled turn is resumed once, shared with timeouts; the watchdog does not count a hold.
- The order of the chain's steps, one audit row per decided call, `agentbus_tool/1` passing with none.
- The attempts a chain records, its cooling times and its round-robin position across turns.
- The token of a turn dies with it, compared in constant time.
