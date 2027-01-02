// `start`: the whole start is checked before the gate, and one that needs an
// approval reaches the rules as such, with all that it would do.

import type { ChainContext } from "../../../../../core/engine/tool-call/interceptor.ts";
import { Task } from "../../../../../core/task/domain/model/task.ts";
import {
  ConversationStartRunCommand,
  StartRunCommand,
} from "../../../commands/start-run/start-run.command.ts";
import type {
  RunSource,
  StartAnswer,
} from "../../../domain/model/run-request.ts";
import {
  drawn,
  lines,
  projectOfRepo,
  requesterOf,
  textsInFull,
} from "./actor.args.ts";
import { GET } from "./get.args.ts";
import type { Checked, Values, Verb } from "./verb.args.ts";

function sourceOf({ shape, version, graph }: Values): RunSource {
  const at = version === undefined ? {} : { version };
  if (shape === undefined) return { kind: "drawn", content: graph };
  return graph === undefined
    ? { kind: "shape", ref: shape, ...at }
    : { kind: "changed", ref: shape, graph, ...at };
}

function start(
  values: Values,
  ctx: ChainContext,
  { approved = false, dryRun = false },
): Promise<StartAnswer> {
  const { actor, task, tainted } = requesterOf(ctx);
  const { agent, project } = actor;
  const workspace = values.workspace as string | undefined;
  const asked = [
    sourceOf(values),
    values.parameters as StartRunCommand["parameters"],
    values.budget_usd,
    values.agents as StartRunCommand["agents"],
    approved,
    dryRun,
  ] as const;
  const { start } = ctx.features.runs;
  // Outside a task, the start opens one for the run.
  return task
    ? start.execute(
        new StartRunCommand({ agent, task, project }, ...asked, workspace),
      )
    : start.execute(
        new ConversationStartRunCommand(
          { agent, project },
          ctx.trigger,
          tainted,
          ...asked,
          workspace === undefined
            ? undefined
            : {
                folder: workspace,
                projectOf: (repo) => projectOfRepo(ctx, repo),
              },
        ),
      );
}

const openedBefore = ({
  task,
  run,
}: Extract<StartAnswer, { kind: "opened-before" }>): string =>
  `Not started: this message already opened the task \`${task}\`${run ? ` for the run \`${run}\`` : ""}, and one message opens one task. Its result is told here. Tell the person, then end your turn.`;

const inNewTask = (task: string, run: string, repo?: string): string =>
  `Opened the task \`${task}\` and started the run \`${run}\` in it.${repo ? ` Its repo is \`${repo}\`.` : ""} You go on with it in that task, not here, and its result is told in this conversation when it ends. Tell the person now that it has started, then end your turn.`;

/** Why this turn starts nothing any more: it has ended its task. */
function ended(ctx: ChainContext): string | undefined {
  const { task } = requesterOf(ctx);
  if (!task) return undefined;
  const last = ctx.taskOps.findLast(
    (o) => o.op === "update" && o.taskId === task,
  );
  return last?.op === "update" && Task.isFinal(last.state)
    ? `Your task becomes ${last.state} when this turn ends, so it starts no run. Nothing was stored.`
    : undefined;
}

/** What the human reads before a run that needs them. */
function approvalOf(
  values: Values,
  answer: Extract<StartAnswer, { kind: "approval" }>,
): Checked {
  const { title, reason, usd, agents, parameters, graph, nested } = answer;
  return {
    reach: "approval",
    // The versions checked: a changed shape asks again.
    content: {
      ...values,
      version: answer.version,
      // Resolved, so that a grant for one repo is none for another.
      workspace: answer.workspace,
      nested: nested.map((n) => [n.id, n.version]),
    },
    shown: {
      title,
      why: reason,
      ...(answer.workspace && { repo: answer.workspace }),
      at_most: `$${usd.toFixed(2)}`,
      agents: agents.join(", ") || "none",
      parameters,
      graph: [
        drawn(graph),
        ...nested.map((n) => `shape ${n.key}:\n${drawn(n.graph)}`),
      ].join("\n"),
    },
    whole: {
      texts: [
        ...textsInFull(graph),
        ...nested.flatMap((n) =>
          textsInFull(n.graph).map((line) =>
            line.startsWith("  ") ? line : `shape ${n.key}, ${line}`,
          ),
        ),
      ],
    },
  };
}

const WAIT =
  "End your turn. You are woken when something needs you, and at the end.";

export const START: Verb = {
  name: "start",
  fields: {
    // Said once, by `get` and `check`.
    shape: { type: "text", description: "" },
    version: GET.fields.version as Verb["fields"][string],
    graph: { type: "graph", description: "" },
    parameters: {
      type: "object",
      description:
        "start, revise: the values of the shape's parameters, by name",
    },
    agents: {
      type: "object",
      description:
        "start: node id to agent id, for a step that lists several agents",
    },
    budget_usd: {
      type: "amount",
      description: "start, revise: the most the run may spend, in USD",
    },
    workspace: {
      type: "text",
      description:
        "start: the git repo the run works in, as create_task takes it; in a task, only the task's own",
    },
  },
  problems({ shape, version, graph, agents }) {
    return [
      ...(shape === undefined && graph === undefined
        ? ["`start` needs `shape`, `graph` or both."]
        : []),
      ...(version !== undefined && shape === undefined
        ? ["`version` goes with `shape`."]
        : []),
      ...(Object.values(agents ?? {}).some((a) => typeof a !== "string")
        ? ["`agents` maps each node id to one agent id."]
        : []),
    ];
  },
  async prepare(values, ctx) {
    const over = ended(ctx);
    if (over) return { error: over };
    const answer = await start(values, ctx, { dryRun: true });
    if (answer.kind === "refused") return { error: lines(answer.problems) };
    if (answer.kind === "opened-before") {
      return { error: openedBefore(answer) };
    }
    return answer.kind === "approval"
      ? approvalOf(values, answer)
      : { reach: "ephemeral" };
  },
  async run(values, ctx, reach) {
    // The gate let a start that needs an approval through: it was granted.
    const answer = await start(values, ctx, {
      approved: reach === "approval",
    });
    if (answer.kind === "refused") return lines(answer.problems);
    if (answer.kind === "opened-before") return openedBefore(answer);
    if (answer.kind !== "started") {
      return "Not started: since it was checked it needs an approval. Call `start` again with the same arguments.";
    }
    return answer.task
      ? inNewTask(answer.task, answer.run.id, answer.workspace)
      : `Started the run \`${answer.run.id}\`. ${WAIT}`;
  },
};
