// The plan tools of adaptive workflows (ADR 0120): `get_plan`, `set_plan` and
// `update_plan`, offered to agents that read an adaptive workflow and gated as
// `plan(Op, Workflow)`.
import type { AgentSpec } from "../../../../../core/agent/domain/model/agent-spec.ts";
import type { ToolSpec } from "../../../../../core/turn/domain/model/tool-call.ts";
import type {
  FeatureAction,
  FeatureTool,
  FeatureUseCases,
} from "../../../../types.ts";
import { AnswerPlanCommand } from "../../../commands/answer-plan/answer-plan.command.ts";
import { MarkPlanStepCommand } from "../../../commands/mark-plan-step/mark-plan-step.command.ts";
import { SetPlanCommand } from "../../../commands/set-plan/set-plan.command.ts";
import { InvalidPlanError } from "../../../domain/errors/invalid-plan.error.ts";
import { PlanNotFoundError } from "../../../domain/errors/plan-not-found.error.ts";
import { STEP_STATUSES } from "../../../domain/model/plan.ts";
import type { PlanView } from "../../../domain/model/plan-progress.ts";
import { GetPlanQuery } from "../../../queries/get-plan/get-plan.query.ts";
import { readDraft, readStep, readStepStatus } from "./plan.args.ts";

/** A read, set or update of the plan of an adaptive workflow run. */
export type PlanAction = {
  kind: "plan";
  op: "get" | "set" | "update";
  workflow: string;
  /** The run's task; the tool picks one when absent. */
  taskId?: string;
  args: Record<string, unknown>;
};

const asFeature = (action: PlanAction) => action as unknown as FeatureAction;
const asPlan = (action: FeatureAction) => action as unknown as PlanAction;

const OPS = {
  get_plan: "get",
  set_plan: "set",
  update_plan: "update",
} as const;

const WORKFLOW = {
  type: "string",
  description: "The adaptive workflow's name",
};
const TASK_ID = {
  type: "string",
  description:
    "The run's task: your own task by default, or your caller's when you are the workflow's planner",
};

/**
 * What a call says now (w7-cutover.md, decision 10): the plan tools are gone,
 * and the code behind them goes in 7f.
 */
const REPLACED_BY: Record<string, string> = {
  get_plan: 'a run is read with the tool `workflow`, `action: "status"`.',
  set_plan:
    'store a graph with the tool `workflow`, `action: "define"`, which `action: "start"` runs.',
  update_plan:
    'change a run with the tool `workflow`, `action: "revise"`, as the server records its progress itself.',
};
const OLD_PLAN =
  "An old plan can be read with `pnpm cli plan <task>`, which the human runs.";

const PLAN_TOOL_SPECS: ToolSpec[] = [
  {
    name: "get_plan",
    description:
      "Read the plan of an adaptive workflow run: size, steps with status and dependencies, approval and revisions.",
    parameters: {
      type: "object",
      properties: { workflow: WORKFLOW, task_id: TASK_ID },
      required: ["workflow"],
    },
  },
  {
    name: "set_plan",
    description:
      "Store the plan of an adaptive workflow run, or a new version of it. Steps come from the workflow's step library; the plan is checked (templates, agents, dependencies without cycles, max_steps) and every problem is returned at once. A revision needs 'reason' and keeps the steps that are done or running.",
    parameters: {
      type: "object",
      properties: {
        workflow: WORKFLOW,
        task_id: TASK_ID,
        size: {
          type: "string",
          description: "The size class, one of the workflow's sizes",
        },
        rationale: {
          type: "string",
          description: "Why this size and these steps, in a few lines",
        },
        risks: { type: "array", items: { type: "string" } },
        steps: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string", description: "Short id: scout, build-api" },
              template: {
                type: "string",
                description: "A step template of the library",
              },
              title: { type: "string" },
              agent: {
                type: "string",
                description: "Leave out for the template's agent",
              },
              depends_on: { type: "array", items: { type: "string" } },
              gate: { type: "string", enum: ["human"] },
              acceptance: {
                type: "array",
                items: { type: "string" },
                description: "How to tell the step is done",
              },
            },
            required: ["id", "template", "title"],
          },
        },
        reason: {
          type: "string",
          description: "Only for a revision: why the plan changes",
        },
      },
      required: ["workflow", "size", "rationale", "steps"],
    },
  },
  {
    name: "update_plan",
    description:
      "Record a step's status (step and status) or the plan's approval (approval) on an adaptive workflow run. Subtasks whose first line says `step: <id>` already set running, done and failed.",
    parameters: {
      type: "object",
      properties: {
        workflow: WORKFLOW,
        task_id: TASK_ID,
        step: { type: "string", description: "A step id of the plan" },
        status: { type: "string", enum: [...STEP_STATUSES] },
        approval: {
          type: "string",
          enum: ["approved", "rejected"],
          description: "Your caller's answer on the plan, as given",
        },
        note: { type: "string" },
      },
      required: ["workflow"],
    },
  },
];

const nonEmpty = (v: unknown): v is string =>
  typeof v === "string" && v.trim() !== "";

/** A plan tool call as an action, or what is wrong with it. */
function toPlanAction(
  name: string,
  args: Record<string, unknown>,
): { action: FeatureAction } | { error: string } {
  const op = OPS[name as keyof typeof OPS];
  const { workflow, task_id: taskId, ...rest } = args;
  if (!nonEmpty(workflow)) {
    return { error: `${name} needs a non-empty string 'workflow'` };
  }
  if (taskId !== undefined && !nonEmpty(taskId)) {
    return { error: `${name}'s 'task_id' must be a non-empty string` };
  }
  return {
    action: asFeature({
      kind: "plan",
      op,
      workflow: workflow.trim(),
      ...(nonEmpty(taskId) && { taskId: taskId.trim() }),
      args: rest,
    }),
  };
}

/**
 * The plan tools, offered to agents that read an adaptive workflow. Any agent's
 * call is still parsed, so the gate denies it (`adaptive_workflow/2`).
 */
export const PLAN_TOOLS: FeatureTool[] = PLAN_TOOL_SPECS.map(
  ({ name, description, parameters }) => ({
    name,
    retired: `\`${name}\` is gone: ${REPLACED_BY[name]} ${OLD_PLAN}`,
    kind: "plan",
    description,
    inputSchema: parameters as Record<string, unknown>,
    offered: (spec: AgentSpec) =>
      spec.workflows?.some((w) => w.kind === "adaptive") === true,
    toAction: (call) => toPlanAction(call.name, call.args),
    term: (action) => {
      const a = asPlan(action);
      return ["plan", a.op, a.workflow];
    },
    execute: (action, ctx) =>
      runPlanTool(asPlan(action), {
        features: ctx.features,
        spec: ctx.spec,
        thread: ctx.trigger.thread,
      }),
  }),
);

export type PlanToolContext = {
  features: Pick<FeatureUseCases, "plans">;
  spec: AgentSpec;
  /** The thread the call comes from: a task's thread. */
  thread: string;
};

function compact(v: PlanView): string {
  const lines = [
    `Plan v${v.version} for task ${v.task} (${v.workflow}): size ${v.size}, approval ${v.approval}${v.approvedVersion ? ` (v${v.approvedVersion})` : ""}, ${v.done}/${v.total} done.`,
    `Rationale: ${v.rationale}`,
    ...v.steps.map(
      (s) =>
        `- ${s.id} [${s.status}] ${s.template}${s.agent ? ` → ${s.agent}` : " → you"}: ${s.title}${s.dependsOn.length ? ` (after ${s.dependsOn.join(", ")})` : ""}${s.gate ? " (gate: human)" : ""}`,
    ),
    v.current.length > 0
      ? `Now: ${v.current.join(", ")}.`
      : v.approval === "pending" || v.approval === "rejected"
        ? `Now: nothing; the plan is ${v.approval === "pending" ? "waiting for approval" : "rejected"}.`
        : "Now: nothing is ready.",
  ];
  return lines.join("\n");
}

/** Runs an allowed plan tool call; the answer is text for the model. */
export function runPlanTool(action: PlanAction, ctx: PlanToolContext): string {
  const { spec, features } = ctx;
  const def = spec.workflows?.find((w) => w.name === action.workflow);
  if (!def?.dir) return `error: no workflow '${action.workflow}'`;
  const { taskId, workflow, settings, view } = features.plans.get.execute(
    new GetPlanQuery(def.dir, ctx.thread, spec.id, action.taskId),
  );
  if (action.op === "get") {
    return view ? compact(view) : `no plan yet for task ${taskId}`;
  }
  if (action.op === "set") {
    const read = readDraft(action.args);
    if ("errors" in read) throw new InvalidPlanError(read.errors);
    const { outcome, view: now } = features.plans.set.execute(
      new SetPlanCommand(taskId, workflow, settings, spec.id, read.draft),
    );
    if (outcome === "unchanged") {
      return `unchanged: this is already v${now.version}\n${compact(now)}`;
    }
    const next =
      now.approval === "pending"
        ? "\nThe plan needs approval: show it to your caller and record the answer with update_plan(approval)."
        : "";
    return `stored v${now.version}\n${compact(now)}${next}`;
  }
  if (!view) return `error: ${new PlanNotFoundError(taskId).message}`;
  const { step, status, approval, note } = action.args;
  if (note !== undefined && !nonEmpty(note)) {
    return "error: 'note' must be a non-empty string";
  }
  if (approval === undefined) {
    return compact(
      features.plans.markStep.execute(
        new MarkPlanStepCommand(
          taskId,
          settings,
          spec.id,
          readStep(step),
          readStepStatus(status),
          note,
        ),
      ),
    );
  }
  if (step !== undefined || status !== undefined) {
    return "error: give either 'approval', or 'step' and 'status'";
  }
  if (approval !== "approved" && approval !== "rejected") {
    return "error: 'approval' must be approved or rejected";
  }
  return compact(
    features.plans.answer.execute(
      new AnswerPlanCommand(taskId, settings, spec.id, approval, note),
    ),
  );
}
