// A plugin's markdown workflow folder as a shape (w7-cutover.md, decision 5):
// a sequence is one `$owner` step for each file in its order, a verification
// loop a bounded loop between its maker and its verifiers.

import {
  type Graph,
  type GraphDocument,
  type GraphEdge,
  type GraphNode,
  OWNER,
} from "./graph.ts";

export type FolderStep = {
  /** The file's name, which is its step's id. */
  readonly name: string;
  readonly description: string;
  /** The file without its frontmatter. */
  readonly text: string;
  readonly agent?: string;
  readonly gate?: boolean;
  readonly next?: readonly string[];
  readonly role?: "maker" | "verifier";
};

export type FolderLoop = {
  readonly maxIterations: number;
  readonly onExhausted: "escalate" | "fail" | "accept-with-findings";
  readonly budgetUsd?: number;
  readonly protectedPaths: readonly string[];
};

export type FolderWorkflow = {
  /** The body of `WORKFLOW.md`. */
  readonly howTo: string;
  /** The root files that are steps, in their order. */
  readonly steps: readonly FolderStep[];
  /** The other files: criteria, protocols and such, by name. */
  readonly others: readonly GraphDocument[];
  /** Left out for a sequence. */
  readonly loop?: FolderLoop;
};

export type FolderGraph =
  | { readonly graph: Graph }
  | { readonly problem: string };

const FINISHED = "finished";
const STOPPED = "stopped";

const end = (
  id: string,
  name: string,
  result: "success" | "failed" | "stopped",
): GraphNode => ({ id, kind: "end", name, result });

function documentsOf({ howTo, others }: FolderWorkflow) {
  const documents: GraphDocument[] = [
    ...(howTo.trim() ? [{ name: "how-to-use", text: howTo.trim() }] : []),
    ...others,
  ];
  const names = documents.map((d) => d.name);
  return {
    graph: documents.length > 0 ? { documents } : {},
    node: names.length > 0 ? { documents: names } : {},
  };
}

/** The first file whose `next` is not just the step after it. */
const branching = (steps: readonly FolderStep[]) =>
  steps.find(({ next }, i) => {
    if (!next) return false;
    const after = steps[i + 1]?.name;
    return after === undefined
      ? next.length > 0
      : next.length !== 1 || next[0] !== after;
  });

function sequence(folder: FolderWorkflow): FolderGraph {
  const { steps } = folder;
  const [first] = steps;
  if (!first) return { problem: "It has no file to make a step of." };
  const odd = branching(steps);
  if (odd) {
    return {
      problem: `The \`next\` of \`${odd.name}.md\` is not just the file after it, and a folder becomes its files one after another; write this workflow as a \`.json\` file.`,
    };
  }
  const documents = documentsOf(folder);
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  steps.forEach((step, i) => {
    const after = steps[i + 1]?.name ?? FINISHED;
    const handed = step.agent ? `Hand this step to \`${step.agent}\`.\n\n` : "";
    nodes.push({
      id: step.name,
      kind: "agent",
      agent: OWNER,
      instructions: `${handed}${step.text}`,
      outcomes: ["done"],
      ...documents.node,
    });
    if (!step.gate) {
      edges.push({ from: step.name, to: after, on: "done" });
      return;
    }
    const gate = `approve-${step.name}`;
    nodes.push({
      id: gate,
      kind: "human",
      instructions: `The step \`${step.name}\` is done (${step.description}). Approve it?`,
      outcomes: ["approve", "stop"],
    });
    edges.push(
      { from: step.name, to: gate, on: "done" },
      { from: gate, to: after, on: "approve" },
      { from: gate, to: STOPPED, on: "stop" },
    );
  });
  nodes.push(end(FINISHED, "done", "success"));
  if (steps.some((s) => s.gate)) {
    nodes.push(end(STOPPED, "stopped", "stopped"));
  }
  return { graph: { start: first.name, nodes, edges, ...documents.graph } };
}

/** Where a loop goes when no iteration is left, and the nodes there. */
function wayOut(
  loop: FolderLoop,
  maker: string,
  verifiers: readonly string[],
): { to: string; nodes: GraphNode[]; edges: GraphEdge[] } {
  if (loop.onExhausted === "fail") {
    return {
      to: "failed",
      nodes: [end("failed", "failed", "failed")],
      edges: [],
    };
  }
  if (loop.onExhausted === "accept-with-findings") {
    const id = "accepted-with-findings";
    return { to: id, nodes: [end(id, id, "success")], edges: [] };
  }
  return {
    to: "decide",
    nodes: [
      {
        id: "decide",
        kind: "human",
        join: "some",
        instructions:
          "No iteration is left and it does not pass. Accept the last result, or stop?",
        inputs: [
          { node: maker, output: "result" },
          ...verifiers.map((node) => ({
            node,
            output: "findings",
            optional: true,
          })),
        ],
        outcomes: ["accept", "stop"],
      },
      end("accepted", "accepted", "success"),
      end(STOPPED, "stopped", "stopped"),
    ],
    edges: [
      { from: "decide", to: "accepted", on: "accept" },
      { from: "decide", to: STOPPED, on: "stop" },
    ],
  };
}

function loopGraph(folder: FolderWorkflow, loop: FolderLoop): FolderGraph {
  const maker = folder.steps.find((s) => s.role === "maker");
  const verifiers = folder.steps.filter((s) => s.role === "verifier");
  const [first] = verifiers;
  if (!maker?.agent || !first || verifiers.some((v) => !v.agent)) {
    return { problem: "A loop needs a maker and a verifier, each an agent." };
  }
  const documents = documentsOf(folder);
  const guarded = loop.protectedPaths.join(", ");
  const turns = loop.maxIterations;
  const out = wayOut(
    loop,
    maker.name,
    verifiers.map((v) => v.name),
  );
  const nodes: GraphNode[] = [
    {
      id: maker.name,
      kind: "agent",
      agent: maker.agent,
      instructions: `${maker.text}${guarded ? `\n\nDo not change ${guarded}.` : ""}`,
      inputs: verifiers.map((v) => ({
        node: v.name,
        output: "findings",
        optional: true,
      })),
      outcomes: ["made"],
      outputs: [{ name: "result", type: "text" }],
      ...(turns > 1 && { maxRuns: turns }),
      tags: ["writes"],
      ...documents.node,
    },
    ...verifiers.map(
      (v): GraphNode => ({
        id: v.name,
        kind: "agent",
        agent: v.agent as string,
        instructions: `${v.text}${guarded ? `\n\nA change to ${guarded} is a blocking finding.` : ""}`,
        inputs: [{ node: maker.name, output: "result" }],
        outcomes: ["pass", "fail"],
        outputs: [{ name: "findings", type: "list" }],
        tags: ["checks"],
        ...documents.node,
      }),
    ),
    end(FINISHED, "done", "success"),
    ...out.nodes,
  ];
  const edges: GraphEdge[] = [
    { from: maker.name, to: first.name, on: "made" },
    ...verifiers.flatMap((v, i): GraphEdge[] => [
      { from: v.name, to: verifiers[i + 1]?.name ?? FINISHED, on: "pass" },
      ...(turns > 1
        ? [
            {
              from: v.name,
              to: maker.name,
              on: "fail",
              maxTimes: turns - 1,
            },
            { from: v.name, to: out.to, on: "exhausted" },
          ]
        : [{ from: v.name, to: out.to, on: "fail" }]),
    ]),
    ...out.edges,
  ];
  return {
    graph: {
      start: maker.name,
      nodes,
      edges,
      ...(loop.budgetUsd !== undefined && {
        limits: { budgetUsd: loop.budgetUsd },
      }),
      ...documents.graph,
    },
  };
}

export const folderGraph = (folder: FolderWorkflow): FolderGraph =>
  folder.loop ? loopGraph(folder, folder.loop) : sequence(folder);
