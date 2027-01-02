# 0206. Entity-first layout and written code standards

Status: accepted (2026-12-31)

Plan: [docs/plan/entity-first](../plan/entity-first/README.md)

Supersedes the folder layout of [0142](0142-full-hexagonal.md) (decisions 1 and 4). Its boundaries stay: a pure domain, all I/O behind ports, one repository per entity, a layer test.

## Context

The layers of 0142 hold, but a reader cannot see them. `core/app` has 27 loose files that mix use cases, engine parts and helpers. One concept is spread out: the `Task` type is in `ports/store/task.ts`, its states in `core/domain/task.ts`, its errors in `core/app/task-service.ts`. `adapters/` lists 15 technologies without saying which call us and which we call. Commands are unnamed inline types. Port names (`Store`, `Queries`, `Adapter`) do not say what kind of thing they are.

Six public hexagonal repos were compared. Each uses part of what is wanted here (in/out folders, a folder per use case, feature modules); none combines them all.

## Decision

1. The standards live in [docs/standards](../standards/README.md) and are binding for new and migrated code.
2. Entity first, then domain, ports, commands and queries ([layout](../standards/layout.md)).
3. Every use case is a class behind an in port, with one `execute(input)` ([patterns](../standards/patterns.md)). This replaces plain functions taking a `deps` object.
4. Ports are named by kind, from a closed list ([components](../standards/components.md)).
5. zod validates input at the edge, and only there. It becomes a direct dependency.
6. Constructor injection, wired by hand in `main/`. No decorators, no container.
7. No command bus: adapters call the in port. With in ports, a bus adds a second way to reach a use case, and a missing handler would show up only at run time.

## Consequences

- A use case, its input and its dependencies are found by file name.
- More files: about three per use case, plus a line in a module.
- Most imports under `src/` and `test/` change, so entities are migrated one at a time, `task` first, and parallel branches will conflict.
- The two layouts coexist during the migration; the layer test must know both.
- Entities import each other in both directions today (`task` and `approval`, `task` and `gate`). The import rules forbid reaching another entity's private files, so `core/app/tasks.ts` must be split between `task` and `engine`, not only moved.
