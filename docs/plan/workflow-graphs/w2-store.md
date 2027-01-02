# W2: the store of shapes

Shapes get a place in the database, the use cases to make and find them, and the MAORCH defaults as a source that fills the store. Nothing runs yet: runs, their tables and the engine are W4, and the tool for agents is W5. Read [semantics.md](semantics.md) ("Shapes written by agents") and `domain/model/shape*.ts` first.

Everything is in `src/features/workflows/`, beside the old feature with the same folder, whose behaviour does not change.

## One JSON format

Agents, default files, routes, the CLI and the database use the same JSON, in `snake_case`: `max_times`, `for_each`, `same_as`, `when_to_use`. One mapper reads and writes it.

- Reading returns either a graph or every problem at once, in the form of `checkGraph`'s problems (`at` and `problem`): a wrong type, a missing field, an unknown field. An unknown field is a problem, because a typing error in `max_times` would otherwise remove a limit in silence.
- Writing and reading again gives the same graph.
- A file or a call holds the shape's `name`, `title`, `description`, `when_to_use`, `not_for` and its graph. Scope, origin, lifetime, status, version and maker are never read from it.

## Tables

One feature migration, version 30.

| Table | Holds |
|---|---|
| `workflow_shapes` | One row per shape: id, name, scope, lifetime, status, top task, whether the server starts it (`system`), latest version |
| `workflow_shape_versions` | One row per version, never updated or deleted: title, texts, graph as JSON, origin, maker, task, time, tainted |
| `workflow_default_switches` | One row per default that was switched, and one for all of them; no row means on |

- An active or draft persistent shape has a unique name in its scope. The index refuses the second one, also when two agents ask at once.
- Ephemeral shapes have no unique name. They are found by id.
- Nothing deletes a row: not the removal of a worktree, a plugin, a task or a default.

## Use cases

| Use case | Does |
|---|---|
| `define-shape` | Checks a graph and stores version 1, ephemeral or persistent |
| `change-shape` | Checks and stores the next version |
| `persist-shape` | Makes a persistent shape from an ephemeral one. The ephemeral one stays as it is, and the new one says which one it came from |
| `archive-shape` | Takes a persistent shape out of use, or back in. By the human, or by an agent for a shape it may change |
| `expire-shapes` | Expires the ephemeral shapes of a tree whose top task ended |
| `list-shapes` | What an actor may see, without graphs; drafts, archived and expired ones only when asked for |
| `get-shape` | One shape by reference, any version, with its graph |
| `sync-default-shapes` | Brings the store in line with the default files and the switches |
| `switch-default-shapes` | Turns all defaults or one of them on or off, then syncs |

- The rules are the domain's: `seeProblem`, `changeProblem`, `persistProblem`. A use case gathers the facts and asks them.
- The same write checks a graph and the shapes it nests, so a nested shape cannot be archived in between without being noticed. Starting a run checks again.
- What a graph is checked against (agents, teams, shapes) comes through ports.
- A refusal carries every problem, since an agent corrects its graph from the answer.
- A shape of `maorch` is not archived or restored by hand, since the next sync would undo it. The answer says to switch the default off or on.
- A persistent shape that an active persistent shape nests is not archived; the answer names the ones that nest it.

## Defaults

- Files beside the code in `src/features/workflows/defaults/`, found from the code's own root and never from the working directory: one `<name>.json` per shape, `{ "system": true, "shape": { … } }`, with `system` only for those the server starts. In this epic there are only test files: the eight real ones are W6.
- What a `system` default nests, at any level, stays on with it. Any other that is on and nests one that is off or skipped is archived too, and comes back with it.
- A default nests defaults only: a shape of `maorch` resolves its nested names among shapes of `maorch` (`resolveNested`, for the check and for the start of a run).
- At start, and after a switch: a new file becomes version 1 with the origin `maorch` and scope `global`; a changed file becomes the next version; an unchanged one changes nothing; the shape of a file that is gone is archived.
- A default that is switched off is archived, and active again when it is switched on. Those marked `system` stay active, and the answer to the switch says so.
- A file that is broken is reported and skipped. The version in the store stays in use.
- A shape of the human with the same name and the scope `global` cannot exist while the default is on. The reason says to switch the default off or choose another name.

## For the human

- CLI: `pnpm cli shapes` with `list`, `show`, `export`, `import`, `archive`, `restore`, `defaults on|off [name]`.
- Routes under `/api/workflow-shapes`, for the later page. The page itself does not change, except that its database tab lists the three tables.

## Slices

| | What | After |
|---|---|---|
| 2a | The JSON mapper | W1 slices |
| 2b | What the domain still lacks: `system`, the shape it came from, archive and restore. The migration and the repository | 2a |
| 2c | Define, change, persist, archive, expire, list, get | 2b |
| 2d | The defaults: source, sync, switches | 2b |
| 2e | CLI and routes | 2c, 2d |
