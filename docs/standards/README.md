# Code standards

How the server code (`src/`) is laid out, named and written. These files are the source of truth: when code and a standard disagree, one of them is a bug.

> **Accepted** ([ADR 0206](../decisions/0206-entity-first-code-standards.md)). The code is being migrated one entity at a time ([plan](../plan/entity-first/README.md)). Until an entity is migrated, its old code keeps the layout in [architecture.md](../architecture.md#layers).

| File | Answers |
| --- | --- |
| [layout.md](layout.md) | Where does this file go, and what may it import? |
| [components.md](components.md) | What kind of thing is this class, and what is it called? |
| [patterns.md](patterns.md) | How is it written? Use cases, validation, errors, transactions, dependency injection |

## The rules in one minute

1. **Entity first.** `core/task/` holds everything about tasks.
2. **One use case, one file, one class**: `CreateTaskUseCase` in `create-task.use-case.ts`.
3. **Every use case has the same shape**: `execute(input)`, where the input is one `Command` or one `Query`.
4. **A port's name says its kind, never its technology**: `TaskRepository`, not `SqliteTasks` or `TaskStarter`.
5. **An adapter's name starts with its technology**: `SqliteTaskRepository`.
6. **zod checks the shape at the edge; the domain checks the meaning.**
7. **Dependencies arrive by constructor**, wired by hand in `main/`.

## How they are enforced

| Standard | Enforced by | State |
| --- | --- | --- |
| Import rules between folders | `test/layers.test.ts` | exists for the old layout; to change with the first migrated entity |
| File suffix, class name and folder agree | a new case in the same test | to write, same moment |
| A port's name ends in a known kind | the same test, from the list in `components.md` | to write, same moment |
| The rest | review: `CLAUDE.md` sends every session and agent here | in this change |

## Changing a standard

Write an ADR, then change the file here in the same commit. A new component kind is added to `components.md` before the first class that uses it.
