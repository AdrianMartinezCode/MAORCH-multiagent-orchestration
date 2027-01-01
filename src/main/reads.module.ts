// The queries more than one module asks, built once and handed on: each by its
// own entity's module. They need only their repository, so a root builds them
// first (ADR 0206).

import type { ApprovalRepository } from "../core/approval/ports/out/approval.repository.ts";
import type { QuestionRepository } from "../core/question/ports/out/question.repository.ts";
import type { TaskRepository } from "../core/task/ports/out/task.repository.ts";
import { approvalReadsModule } from "./approval.module.ts";
import { questionReadsModule } from "./question.module.ts";
import {
  type TaskReadsModule,
  taskReadsModule,
} from "./task-lifecycle.module.ts";

export type Reads = TaskReadsModule &
  ReturnType<typeof approvalReadsModule> &
  ReturnType<typeof questionReadsModule>;

export function readsModule(store: {
  tasks: TaskRepository;
  approvals: ApprovalRepository;
  questions: QuestionRepository;
}): Reads {
  return {
    ...taskReadsModule(store.tasks),
    ...approvalReadsModule(store.approvals),
    ...questionReadsModule(store.questions),
  };
}
