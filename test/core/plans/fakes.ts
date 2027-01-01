import { Task } from "../../../src/core/task/domain/model/task.ts";
import type { FindTaskChainPort } from "../../../src/core/task/ports/in/find-task-chain.port.ts";
import type { ListSubtasksPort } from "../../../src/core/task/ports/in/list-subtasks.port.ts";
import type { RecordTaskEventPort } from "../../../src/core/task/ports/in/record-task-event.port.ts";
import { readAdaptive } from "../../../src/core/workflow/domain/model/adaptive-settings.ts";
import type { Workflow } from "../../../src/core/workflow/domain/model/workflow.ts";
import type {
  ApprovalChange,
  NewRevision,
  PlanStep,
  StepStatus,
  StoredPlan,
} from "../../../src/features/plans/domain/model/plan.ts";
import type { PlanRepository } from "../../../src/features/plans/ports/out/plan.repository.ts";

const AT = "2026-01-01T00:00:00.000Z";

export class MapPlans implements PlanRepository {
  private readonly all = new Map<string, StoredPlan>();

  get(taskId: string) {
    return this.all.get(taskId) ?? null;
  }
  byWorkflow(workflow: string) {
    return [...this.all.values()].filter((p) => p.workflow === workflow);
  }
  revise(
    taskId: string,
    workflow: string,
    rev: NewRevision,
    approval: ApprovalChange,
  ) {
    const old = this.get(taskId);
    const version = (old?.version ?? 0) + 1;
    this.all.set(taskId, {
      taskId,
      workflow,
      version,
      approval: approval.approval,
      createdAt: old?.createdAt ?? AT,
      updatedAt: AT,
      revisions: [
        ...(old?.revisions ?? []),
        { ...rev, version, createdAt: AT },
      ],
      marks: old?.marks ?? {},
    });
    return this.setApproval(taskId, approval);
  }
  setApproval(taskId: string, { approval, by, note, version }: ApprovalChange) {
    const plan = this.need(taskId);
    return this.save({
      ...plan,
      approval,
      ...(by !== undefined && { approvalBy: by }),
      ...(note !== undefined && { approvalNote: note }),
      ...(approval === "approved" && {
        approvedVersion: version ?? plan.version,
      }),
    });
  }
  mark(
    taskId: string,
    stepId: string,
    status: StepStatus,
    by: string,
    note?: string,
  ) {
    const plan = this.need(taskId);
    const mark = { status, by, at: AT, ...(note !== undefined && { note }) };
    return this.save({ ...plan, marks: { ...plan.marks, [stepId]: mark } });
  }
  private need(taskId: string) {
    const plan = this.get(taskId);
    if (!plan) throw new Error(`no plan for ${taskId}`);
    return plan;
  }
  private save(plan: StoredPlan) {
    this.all.set(plan.taskId, plan);
    return plan;
  }
}

export const workflow: Workflow = {
  name: "ship",
  description: "d",
  kind: "adaptive",
  settings: { planner: "planner" },
  body: "",
  dir: "/wf/ship",
  depth: 0,
  files: [
    {
      name: "build",
      path: "build.md",
      group: "",
      description: "d",
      agent: "builder",
      extra: { when: "always" },
    },
  ],
  subs: [],
};
export const settings = readAdaptive(workflow);

export const steps: PlanStep[] = [
  { id: "a", template: "build", title: "A", dependsOn: [], acceptance: [] },
  {
    id: "b",
    template: "build",
    title: "B",
    agent: "writer",
    dependsOn: ["a"],
    acceptance: [],
  },
];

/** Task `t_root` with subtask `t_child`, no plans, and the ports over them. */
export function world() {
  const task = (id: string, parentTaskId?: string) =>
    Task.create(
      {
        id,
        agent: "lead",
        requestedBy: "human",
        input: "do it",
        ...(parentTaskId && { parentTaskId }),
      },
      AT,
    );
  const tasks = [task("t_root"), task("t_child", "t_root")];
  const plans = new MapPlans();
  const events: {
    taskId: string;
    type: string;
    data?: Record<string, unknown> | undefined;
    storedVersion?: number | undefined;
  }[] = [];
  const findTaskChain: FindTaskChainPort = {
    execute: ({ id }) => {
      const chain: Task[] = [];
      let at = tasks.find((t) => t.id === id);
      while (at) {
        chain.push(at);
        const parent = at.parentTaskId;
        at = tasks.find((t) => t.id === parent);
      }
      return chain;
    },
  };
  const listSubtasks: ListSubtasksPort = {
    execute: ({ taskId }) => tasks.filter((t) => t.parentTaskId === taskId),
  };
  const recordTaskEvent: RecordTaskEventPort = {
    execute: ({ taskId, type, data }) => {
      events.push({
        taskId,
        type,
        data,
        storedVersion: plans.get(taskId)?.version,
      });
    },
  };
  /** Stores the next version of a plan of `t_root`. */
  const seed = (
    approval: ApprovalChange["approval"] = "pending",
    name = "ship",
  ) =>
    plans.revise(
      "t_root",
      name,
      { size: "small", rationale: "r", risks: [], steps, by: "lead" },
      { approval },
    );
  return { plans, events, findTaskChain, listSubtasks, recordTaskEvent, seed };
}
