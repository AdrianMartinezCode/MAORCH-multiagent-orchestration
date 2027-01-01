# Layout

```text
src/
  core/
    <entity>/                task, message, approval, question, agent, gate, turn, ...
      domain/
        model/               the entity, its states and its rules
        errors/              one DomainError per file
      ports/
        in/                  one port per use case
        out/                 what the entity needs from outside
      commands/<use-case>/   changes something
      queries/<use-case>/    only reads
    engine/                  long-running processes: dispatcher, runners, turn commit, watchdog, tool-call chain; queries that join entities with what is live
      <use-case>/            one folder per use case: its command or query, port and use case
      runners/, tool-call/   the turns run here, and the chain every tool call passes
      <entity>-tools/        the tools an agent calls inside a turn
    shared/                  UseCase, DomainError, Caller, UnitOfWork, EventPublisher, Clock, IdGenerator
  features/<feature>/        optional modules, same shape: memory, feedback, evals, plans, plugins, workflows
    adapters/{in,out}/<tech>/  the feature's own entry points and implementations
  adapters/
    in/<tech>/<entity>/      http, mcp, cli: they call us
    out/<tech>/              sqlite, swipl, claude, openai, git, ...: we call them
  contract/                  response types the page imports
  sdk/                       what agent packages import
  main/                      builds and connects everything, and the process of `serve` and `run`: signals, polling, restart
```

- Names are singular: `core/task/`, not `core/tasks/`.
- Create a folder when it has a file, not before.
- A core entity's adapters stay outside it, because one SQLite store and one HTTP app serve them all. A feature keeps its own, so that it can be added or removed whole.

## What may import what

| From | May import |
| --- | --- |
| `shared` | itself, and the entities' `domain` for types in its ports (an event names a `Message`) |
| `<entity>/domain` | its own domain, `shared`, another entity's `domain` |
| `<entity>/ports` | the domains, `shared`, its own command and query files; a port in `ports/out/` also the other out ports of its entity (a repository of readers) |
| `<entity>/commands`, `queries` | its own domain and ports, `shared`, and another entity's **public files** |
| `engine` | any entity's public files and out ports, `shared` |
| `features/<feature>` | the same as an entity, plus the features in its `dependsOn` |
| `adapters` | `core` and `features`, except `*.use-case.ts`; their own libraries |
| `features/<feature>/index.ts` | the feature's own files, its use cases included: it is the feature's module. A feature too big for one file splits it in `<part>.module.ts` files beside it, which `index.ts` joins (evals) |
| `contract`, `sdk` | public files and `shared` |
| `main` | everything |

**Public files** of an entity: `domain/`, `ports/in/`, `*.command.ts` and `*.query.ts`. Another entity may not import the rest. `ports/out/` is open only to `engine`, to the adapters that implement it and to `main`; a `*.use-case.ts` only to `main`, or to its own feature's `index.ts`. A row type that the page or another entity needs therefore lives in `domain/model/`, not beside the port.

Core never names an optional feature; it reaches features through the registry, as today ([ADR 0139](../decisions/0139-feature-modules-contract.md)). No clock, random id, environment or disk in `core` or in a feature's core folders ([ADR 0142](../decisions/0142-full-hexagonal.md)).

## File names

`<name>.<kind>.ts`, in kebab-case. The class inside is the same words in PascalCase.

| File | Holds |
| --- | --- |
| `create-task.command.ts` | `CreateTaskCommand` |
| `find-agent.query.ts` | `FindAgentQuery` |
| `create-task.use-case.ts` | `CreateTaskUseCase` |
| `create-task.port.ts` | `CreateTaskPort` |
| `task.repository.ts` in `ports/out/` | `TaskRepository` |
| `sqlite-task.repository.ts` in `adapters/out/sqlite/` | `SqliteTaskRepository` |
| `invalid-task.error.ts` | `InvalidTaskError` |
| `create-task.request.ts` | `CreateTaskRequest` |
| `task.response.ts` | `TaskResponse` |
| `create-task.route.ts`, `.tool.ts`, `.cli.ts` | the HTTP, MCP or CLI entry point |
| `task.routes.ts`, `task.tools.ts`, `task.commands.ts` | the list of an entity's entry points, in order |
| `task.args.ts` | argument schemas that several tools of an entity share |
| `task.module.ts` in `main/` | `taskModule` |

Files in `domain/model/` have no suffix: `task.ts`, `task-state.ts`. The exception is a domain service, `delegation-limits.domain-service.ts`. `unit-of-work.ts` has none either, because the name is the kind.
