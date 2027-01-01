// Tasks in the state a test or a demo needs, made and moved by the same rules as
// the real ones (`Task.create`, `MoveTaskUseCase`), so a seed cannot hold a task
// the system would never make.
import { randomBytes } from "node:crypto";
import { MoveTaskCommand } from "../../src/core/task/commands/move-task/move-task.command.ts";
import { MoveTaskUseCase } from "../../src/core/task/commands/move-task/move-task.use-case.ts";
import { type NewTask, Task } from "../../src/core/task/domain/model/task.ts";
import type { TaskRepository } from "../../src/core/task/ports/out/task.repository.ts";

type Move = ConstructorParameters<typeof MoveTaskCommand>;

/** A new `submitted` task with its first event; a random id unless given. */
export function seedTask(
  tasks: Pick<TaskRepository, "add" | "append">,
  fields: NewTask,
): Task {
  const id = fields.id ?? `t_${randomBytes(4).toString("hex")}`;
  const task = Task.create({ ...fields, id }, new Date().toISOString());
  tasks.add(task);
  tasks.append(id, "task.state", { state: task.state });
  return task;
}

/** Moves the task, or returns null when it is gone or the move is refused. */
export function tryMoveTask(tasks: TaskRepository, ...move: Move): Task | null {
  return new MoveTaskUseCase(tasks, { now: () => Date.now() }).execute(
    new MoveTaskCommand(...move),
  );
}

/** `tryMoveTask` that throws, so a seed that cannot be made fails its test. */
export function moveTask(tasks: TaskRepository, ...move: Move): Task {
  const [id, state] = move;
  const moved = tryMoveTask(tasks, ...move);
  if (moved) return moved;
  const task = tasks.get(id);
  if (!task) throw new Error(`no task ${id}`);
  throw new Error(`task ${id} is ${task.state}, cannot become ${state}`);
}
