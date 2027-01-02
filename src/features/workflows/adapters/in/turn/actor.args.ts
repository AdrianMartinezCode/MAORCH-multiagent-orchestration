// Who calls the `workflow` tool, and how its answers write a shape.

import type { ChainContext } from "../../../../../core/engine/tool-call/interceptor.ts";
import { DomainError } from "../../../../../core/shared/domain.error.ts";
import {
  actingWorkspace,
  workspaceOf,
} from "../../../../../core/task/domain/model/task-workspace.ts";
import { FindTaskChainQuery } from "../../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { FindThreadTaskQuery } from "../../../../../core/task/queries/find-thread-task/find-thread-task.query.ts";
import { FindMemoryProjectQuery } from "../../../../memory/queries/find-memory-project/find-memory-project.query.ts";
import { ShapeRefusedError } from "../../../domain/errors/shape-refused.error.ts";
import type { Graph } from "../../../domain/model/graph.ts";
import type { GraphProblem } from "../../../domain/model/graph-check-problem.ts";
import type { ShapeScope } from "../../../domain/model/shape.ts";
import type { ShapeRequester } from "../../../domain/model/shape-request.ts";
import { GetShapeQuery } from "../../../queries/get-shape/get-shape.query.ts";
import { graphLines, type JsonGraph } from "../cli/format.cli.ts";

/** The top task of a thread that is no task: no ephemeral shape is of it. */
const NO_TASK = "-";

/** What it takes to know who looks; a turn's prompt has no chain context. */
export type Looking = {
  tasks: Pick<ChainContext["tasks"], "findThreadTask" | "findTaskChain">;
  features: Pick<ChainContext["features"], "memory">;
  trigger: { thread: string };
  spec: ChainContext["spec"];
  agent: { memoryRoot: string };
  thread: { tainted?: boolean };
};

/** The project of the shapes and notes of a turn of the agent on `repo`. */
export function projectOfRepo(
  ctx: Pick<Looking, "features" | "spec" | "agent">,
  repo: string,
): string | null {
  return (
    ctx.features.memory.findProject.execute(
      new FindMemoryProjectQuery(ctx.spec.id, repo, ctx.agent.memoryRoot),
    )?.key ?? null
  );
}

export function requesterOf(ctx: Looking) {
  const task = ctx.tasks.findThreadTask.execute(
    new FindThreadTaskQuery(ctx.trigger.thread),
  );
  const top = task
    ? ctx.tasks.findTaskChain.execute(new FindTaskChainQuery(task.id)).at(-1)
    : undefined;
  const repo = workspaceOf(task, ctx.spec)?.repo;
  const project = repo ? projectOfRepo(ctx, repo) : null;
  return {
    actor: {
      kind: "agent",
      agent: ctx.spec.id,
      topTask: top?.id ?? task?.id ?? NO_TASK,
      project,
    },
    tainted: ctx.thread.tainted ?? false,
    task: task?.id,
    workspace: actingWorkspace(task, ctx.spec),
  } satisfies ShapeRequester;
}

export type Requester = ReturnType<typeof requesterOf>;

/** A write needs a task: an ephemeral shape lives with it. */
export function writerOf(ctx: ChainContext, verb: string): Requester {
  const by = requesterOf(ctx);
  if (!by.task) {
    const what =
      verb === "cancel" || verb === "revise"
        ? `\`${verb}\` works only from the task of the run, and this thread is no task. A run that you started here has a task of its own, where you go on with it; \`status\` with its id shows it here.`
        : `\`${verb}\` works only in a task, and this thread is none. Use \`check\` to test a graph here, or hand the work to an agent with create_task and let it ${verb} the shape there.`;
    throw new NoTaskError(what);
  }
  return by;
}

class NoTaskError extends DomainError {
  readonly kind = "invalid";
}

/** The scope a persistent shape gets; `project`, the default, is one's own. */
export function scopeFor(by: Requester, scope = "project"): ShapeScope {
  if (scope !== "project") return scope as ShapeScope;
  const { project } = by.actor;
  if (project === null) {
    throw new NoTaskError(
      "This task has no project, so there is no project scope; give `scope` as `global`, which needs the human's approval.",
    );
  }
  return `project:${project}`;
}

export const lines = (problems: readonly GraphProblem[]): string =>
  [
    `${problems.length} ${problems.length === 1 ? "problem" : "problems"}:`,
    ...problems.map(({ at, problem }) => `${at}: ${problem}`),
  ].join("\n");

/** `run`, with every problem of a refused shape told one per line. */
export function told<T>(run: () => T): T {
  try {
    return run();
  } catch (e) {
    if (e instanceof ShapeRefusedError) {
      throw new NoTaskError(lines(e.problems));
    }
    throw e;
  }
}

export const drawn = (graph: unknown): string =>
  graphLines(graph as JsonGraph)
    .join("\n")
    .replaceAll("[asks you]", "[asks the caller or the human]");

type Texts = {
  nodes?: readonly {
    id: string;
    instructions?: string;
    acceptance?: string;
    documents?: readonly string[];
  }[];
  documents?: readonly { name: string; text: string }[];
};

const block = (head: string, text: string): string[] => [
  `${head}:`,
  ...text.split("\n").map((line) => `  ${line}`),
];

/** Every text of a graph in full, one entry a line: `drawn` cuts them. */
export const textsInFull = (graph: unknown): string[] =>
  textBlocks(graph).flat();

/** The texts of a graph, each with its heading: one text is one block. */
export function textBlocks(graph: unknown): string[][] {
  const { nodes = [], documents = [] } = graph as Texts;
  return [
    ...nodes.flatMap((node) => [
      ...(node.instructions
        ? [block(`step ${node.id}, instructions`, node.instructions)]
        : []),
      ...(node.acceptance
        ? [block(`step ${node.id}, acceptance`, node.acceptance)]
        : []),
      ...(node.documents?.length
        ? [[`step ${node.id} attaches: ${node.documents.join(", ")}`]]
        : []),
    ]),
    ...documents.map((d) => block(`document ${d.name}`, d.text)),
  ];
}

/** One version of a shape as `define` takes it. */
export function contentOf(
  ctx: ChainContext,
  by: Requester,
  ref: string,
  version?: number,
) {
  const detail = ctx.features.shapes.get.execute(
    new GetShapeQuery(by.actor, ref, version),
  );
  const { name, title, description, whenToUse, notFor } = detail.shape;
  const content: Record<string, unknown> = {
    name,
    title,
    description,
    when_to_use: whenToUse,
    not_for: notFor,
    ...detail.graph,
  };
  return { ...detail, content, graphOf: detail.graph as unknown as Graph };
}
