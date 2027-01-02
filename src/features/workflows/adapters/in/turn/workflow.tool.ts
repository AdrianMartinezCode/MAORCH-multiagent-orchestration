// The tool `workflow` of a turn (docs/plan/workflow-graphs/w5-agents.md). Each
// action is a file of its own; this one joins them to the chain.

import type { AnyFeatureTool, FeatureAction } from "../../../../types.ts";
import type { Prepare, Reach } from "./verb.args.ts";
import {
  readWorkflowCall,
  VERBS,
  verbOf,
  type WorkflowCall,
} from "./workflow.args.ts";

type WorkflowAction = {
  kind: "workflow";
  op: string;
  reach: Reach;
  call: WorkflowCall;
  content?: Record<string, unknown>;
  shown?: Record<string, unknown>;
  whole?: Record<string, unknown>;
};

const asFeature = (action: WorkflowAction) =>
  action as unknown as FeatureAction;
const asWorkflow = (action: FeatureAction) =>
  action as unknown as WorkflowAction;

/** JSON with sorted keys: the same content reads the same however it was sent. */
const sorted = (value: unknown): string =>
  JSON.stringify(value, (_, v) =>
    typeof v === "object" && v !== null && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : v,
  );

const SCHEMAS = {
  text: { type: "string" },
  count: { type: "integer", minimum: 1 },
  flag: { type: "boolean" },
  amount: { type: "number", exclusiveMinimum: 0 },
  // `status` takes `graph: true` under the same name.
  graph: { type: ["object", "boolean"] },
  object: { type: "object" },
} as const;

// A field that several actions take says what it is for once: the first words.
const properties = Object.fromEntries(
  [...VERBS]
    .reverse()
    .flatMap((verb) => Object.entries(verb.fields))
    .filter(([, field]) => field.description !== "")
    .map(([name, { type, description }]) => [
      name,
      { ...SCHEMAS[type], description },
    ]),
);

export const WORKFLOW_TOOL: AnyFeatureTool = {
  name: "workflow",
  kind: "workflow",
  description: [
    "Workflow shapes: graphs of steps that agents and the human carry out, and their runs.",
    "Actions: help (topic) the guides, `defining` and `running`; list (query) the shapes you can use, recommended first; get (shape, version) one, as lines and JSON; check (graph) a graph, storing nothing; define (graph, persistent, scope) a new shape, or its next version with shape and version; persist (shape, name, scope) an ephemeral one;",
    "start (shape or graph or both, version, parameters, agents, budget_usd) a run in your task, then end your turn; status (run) how a run stands, or (run, graph: true) the graph it follows now, as revise takes it, or without run the runs of this task, or (run, node, item, execution) what one step returned, whole; revise (run, graph, parameters, budget_usd, reason) an open run of yours, then end your turn; decide (run, node, item, decision, on, outputs) what to do with a step of your run that waits for you; cancel (run, reason) a run of your task or below.",
  ].join(" "),
  inputSchema: {
    type: "object",
    properties: {
      action: { type: "string", enum: VERBS.map((v) => v.name) },
      ...properties,
    },
    required: ["action"],
  },
  optIn: true,
  toAction(call) {
    const read = readWorkflowCall(call.args);
    if ("error" in read) return read;
    const op = read.call.action;
    return {
      action: asFeature({
        kind: "workflow",
        op,
        // Until `prepare` has worked it out, a write reaches as far as can be.
        reach: verbOf(op)?.prepare ? "wide" : "read",
        call: read.call,
      }),
    };
  },
  prepare(action, ctx) {
    const a = asWorkflow(action);
    const prepared = (checked: Prepare | undefined) => {
      if (!checked) return { action };
      return "error" in checked
        ? { error: checked.error }
        : { action: asFeature({ ...a, ...checked }) };
    };
    const checked = verbOf(a.op)?.prepare?.(a.call, ctx);
    return checked instanceof Promise
      ? checked.then(prepared)
      : prepared(checked);
  },
  term(action) {
    const { op, reach, content, call } = asWorkflow(action);
    return ["workflow", op, [reach, sorted(content ?? call)]];
  },
  label(action) {
    const { op, shown } = asWorkflow(action);
    return shown && { action: op, ...shown };
  },
  whole: (action) => asWorkflow(action).whole,
  execute(action, ctx) {
    const { op, call, reach } = asWorkflow(action);
    const verb = verbOf(op);
    if (!verb) throw new Error(`no workflow action ${op}`);
    return verb.run(call, ctx, reach);
  },
};
