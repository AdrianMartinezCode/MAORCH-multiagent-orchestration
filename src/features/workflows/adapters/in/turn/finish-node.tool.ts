// The tool `finish_node` of a turn: offered only while the task of the turn has
// a step to end, whether or not the server offers `workflow`.

import { Task } from "../../../../../core/task/domain/model/task.ts";
import type {
  FeatureAction,
  FeatureRepositories,
  FeatureTool,
} from "../../../../types.ts";
import { FinishNodeCommand } from "../../../commands/finish-node/finish-node.command.ts";
import { isOwnerStep } from "../../../domain/model/engine-owner-step.ts";
import type { RunValues } from "../../../domain/model/run.ts";
import { writerOf } from "./actor.args.ts";
import type { Field } from "./verb.args.ts";
import { readFields } from "./workflow.args.ts";

const FIELDS: Readonly<Record<string, Field>> = {
  outcome: {
    type: "text",
    description: "One of the outcomes that your step allows",
    required: true,
  },
  outputs: {
    type: "object",
    description: "The outputs that your step asks for, by name",
  },
  run: {
    type: "text",
    description: "Only when more than one step waits: the run's id",
  },
  node: {
    type: "text",
    description: "Only when more than one step waits: the step's id",
  },
  item: {
    type: "count",
    description: "Only for one item of a `for_each`, 1 for the first",
  },
};

type FinishAction = {
  kind: "finish_node";
  outcome: string;
  outputs?: RunValues;
  run?: string;
  node?: string;
  item?: number;
};

const asFinish = (action: FeatureAction) => action as unknown as FinishAction;

/** Whether the task runs a step, or owns a run where one of its own waits. */
function hasStep(
  { workflowRuns: runs }: FeatureRepositories,
  { agent, thread }: { agent: string; thread: string },
): boolean {
  const task = Task.idOf(thread);
  if (!task) return false;
  const attempt = runs.attemptOfTask(task);
  if (
    attempt?.state === "running" &&
    runs.get(attempt.runId)?.status === "open"
  ) {
    return true;
  }
  return runs.ofOwnerTask(task).some(({ id, status }) => {
    const run = status === "open" ? runs.get(id) : null;
    if (run?.ownerAgent !== agent) return false;
    return runs.attempts(id).some((a) => {
      const node = run.state.graph.nodes.find((n) => n.id === a.node);
      return a.state === "running" && !!node && isOwnerStep(node);
    });
  });
}

export const FINISH_NODE_TOOL: FeatureTool = {
  name: "finish_node",
  kind: "finish_node",
  description:
    "Ends your step of a workflow run with its outcome and outputs, as your brief asks. Every problem is answered at once; calling again replaces what you gave.",
  inputSchema: {
    type: "object",
    properties: {
      outcome: { type: "string", description: FIELDS.outcome?.description },
      outputs: { type: "object", description: FIELDS.outputs?.description },
      run: { type: "string", description: FIELDS.run?.description },
      node: { type: "string", description: FIELDS.node?.description },
      item: {
        type: "integer",
        minimum: 1,
        description: FIELDS.item?.description,
      },
    },
    required: ["outcome"],
  },
  offeredIn: hasStep,
  toAction(call) {
    const read = readFields("finish_node", FIELDS, call.args);
    if ("error" in read) return read;
    const action = { kind: "finish_node", ...read.values };
    return { action: action as unknown as FeatureAction };
  },
  term: (action) => ["finish_node", asFinish(action).outcome],
  execute(action, ctx) {
    const { outcome, outputs, run, node, item } = asFinish(action);
    const { actor, task } = writerOf(ctx, "finish_node");
    const answer = ctx.features.runs.finishNode.execute(
      new FinishNodeCommand(
        { agent: actor.agent, task: task as string },
        outcome,
        outputs,
        {
          ...(run !== undefined && { run }),
          ...(node !== undefined && { node }),
          ...(item !== undefined && { item }),
        },
        true,
      ),
    );
    if (answer.kind === "refused") return answer.problems.join("\n");
    return answer.own
      ? "Stored: your step is over and the run goes on. End your turn: you are woken when something needs you, and at the end."
      : "Stored. End your turn.";
  },
};
