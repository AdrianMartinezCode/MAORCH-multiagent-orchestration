// What a model reads of the tool `workflow`: its declaration and one answer of
// each action. A change to a text is meant to show here, since every call pays
// for it.
import { describe, expect, it } from "vitest";
import { WORKFLOW_TOOL } from "../../../src/features/workflows/adapters/in/turn/workflow.tool.ts";
import { agentStep, content } from "./support/shape-use-cases.ts";
import { turns } from "./support/workflow-turns.ts";

const graph = content({
  parameters: [
    {
      name: "branch",
      type: "text",
      description: "Branch to review",
      required: true,
    },
    {
      name: "rounds",
      type: "number",
      description: "Rounds",
      required: false,
      default: 2,
    },
  ],
  limits: { budget_usd: 5, max_executions: 6 },
});
const broken = content({
  nodes: [{ ...agentStep, agent: "ghost", effort: "high" }],
  edges: [{ from: "a", to: "nowhere", on: "maybe" }],
});

/** Ids differ between runs. */
const stable = (text: string) =>
  text.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{22}/g, "<id>");

describe("the texts of workflow", () => {
  it("declares its description and schema", () => {
    expect({
      description: WORKFLOW_TOOL.description,
      inputSchema: WORKFLOW_TOOL.inputSchema,
    }).toMatchInlineSnapshot(`
      {
        "description": "Workflow shapes: graphs of steps that agents and the human carry out, and their runs. Actions: help (topic) the guides, \`defining\` and \`running\`; list (query) the shapes you can use, recommended first; get (shape, version) one, as lines and JSON; check (graph) a graph, storing nothing; define (graph, persistent, scope) a new shape, or its next version with shape and version; persist (shape, name, scope) an ephemeral one; start (shape or graph or both, version, parameters, agents, budget_usd) a run in your task, then end your turn; status (run) how a run stands, or (run, graph: true) the graph it follows now, as revise takes it, or without run the runs of this task, or (run, node, item, execution) what one step returned, whole; revise (run, graph, parameters, budget_usd, reason) an open run of yours, then end your turn; decide (run, node, item, decision, on, outputs) what to do with a step of your run that waits for you; cancel (run, reason) a run of your task or below.",
        "inputSchema": {
          "properties": {
            "action": {
              "enum": [
                "help",
                "list",
                "get",
                "check",
                "define",
                "persist",
                "start",
                "status",
                "revise",
                "decide",
                "cancel",
              ],
              "type": "string",
            },
            "agents": {
              "description": "start: node id to agent id, for a step that lists several agents",
              "type": "object",
            },
            "budget_usd": {
              "description": "start, revise: the most the run may spend, in USD",
              "exclusiveMinimum": 0,
              "type": "number",
            },
            "decision": {
              "description": "decide: take an edge, run the step again, skip it, end the run, or fail one item",
              "type": "string",
            },
            "execution": {
              "description": "status with node: which execution of the step, the last by default",
              "minimum": 1,
              "type": "integer",
            },
            "graph": {
              "description": "check, define, start: the whole shape as one object: name, title, description, when_to_use, not_for, start, nodes, edges, and parameters and limits when it has them; start with \`shape\` takes only the graph part; status: \`true\`, for the graph that the run follows now",
              "type": [
                "object",
                "boolean",
              ],
            },
            "item": {
              "description": "status, decide: which item of a \`for_each\` step, 1 for the first",
              "minimum": 1,
              "type": "integer",
            },
            "name": {
              "description": "persist: its name, if not the one it has",
              "type": "string",
            },
            "node": {
              "description": "status, decide: the id of the step",
              "type": "string",
            },
            "on": {
              "description": "decide take: the outcome to go on by",
              "type": "string",
            },
            "outputs": {
              "description": "decide take: outputs for a step that returned none",
              "type": "object",
            },
            "parameters": {
              "description": "start, revise: the values of the shape's parameters, by name",
              "type": "object",
            },
            "part": {
              "description": "status with node or graph: which part of a long answer",
              "minimum": 1,
              "type": "integer",
            },
            "persistent": {
              "description": "define: keep it beyond this task (default false)",
              "type": "boolean",
            },
            "query": {
              "description": "list: words to look for",
              "type": "string",
            },
            "reason": {
              "description": "cancel, revise: why",
              "type": "string",
            },
            "run": {
              "description": "status, revise, decide, cancel: the run's id",
              "type": "string",
            },
            "scope": {
              "description": "a persistent shape's \`project\` (default), \`global\` or \`plugin:<id>\`; the last two need the human's approval",
              "type": "string",
            },
            "shape": {
              "description": "get, persist, start, define of a new version: the shape's name, \`scope:name\` or id",
              "type": "string",
            },
            "topic": {
              "description": "help: which guide; without it, the list of them",
              "type": "string",
            },
            "version": {
              "description": "get, start: an older version; define with \`shape\`: the version you changed",
              "minimum": 1,
              "type": "integer",
            },
            "workspace": {
              "description": "start: the git repo the run works in, as create_task takes it; in a task, only the task's own",
              "type": "string",
            },
          },
          "required": [
            "action",
          ],
          "type": "object",
        },
      }
    `);
  });

  it("answers each action", async () => {
    const world = turns();
    const turn = world.turn({ task: world.task() });
    const call = async (args: Record<string, unknown>) =>
      stable(await turn.call(args));
    const said: string[] = [];
    const say = async (args: Record<string, unknown>) => {
      said.push(`## ${String(args.action)}\n${await call(args)}`);
    };
    await say({ action: "check", graph });
    await say({ action: "check", graph: broken });
    await say({ action: "define", graph });
    const id = world.store.shapes.list()[0]?.id;
    await say({ action: "persist", shape: id });
    await say({ action: "list" });
    await say({ action: "get", shape: "review-loop" });
    await say({ action: "get", shape: "s", graph });
    expect(said.join("\n\n")).toMatchInlineSnapshot(`
      "## check
      No problems.
      graph, starting at a:
        a  [agent builder]
            "Do it"
            done -> done
        done  [end "done": success]
      limits: budget_usd 5, max_executions 6
      It takes at most 6 executions.

      ## check
      5 problems:
      graph: The graph has no \`end\`; add a node of kind \`end\`.
      a -maybe-> nowhere: No node is named \`nowhere\`; fix \`to\` or add the node.
      a -maybe-> nowhere: \`maybe\` is not an outcome of \`a\`; use one of its outcomes, or add it to them.
      node a: The outcome \`done\` has no edge; draw one from this node, to a node or \`$owner\`.
      node a: No agent or team is named \`ghost\`; use one that exists.

      ## define
      Defined the ephemeral shape \`review-loop\` as \`<id>\`, version 1. Only this tree of tasks sees it; name it by that id to start it.

      ## persist
      Persisted \`review-loop\` in scope \`project:alpha\`, version 1. Name it \`review-loop\` to start it.

      ## list
      - \`review-loop\`: Review loop
        when: A change
        not for: A question
        parameters: branch (text), rounds (number, default 2)
        at most $5, 6 executions
      - \`<id>\`: Review loop
        when: A change
        not for: A question
        parameters: branch (text), rounds (number, default 2)
        at most $5, 6 executions

      ## get
      \`review-loop\` (project:alpha, version 1): Review loop
      graph, starting at a:
        a  [agent builder]
            "Do it"
            done -> done
        done  [end "done": success]
      limits: max_executions 6, budget_usd 5
      JSON, as \`define\` takes it:
      {"name":"review-loop","title":"Review loop","description":"Builds and reviews","when_to_use":"A change","not_for":"A question","start":"a","parameters":[{"name":"branch","type":"text","description":"Branch to review","required":true},{"name":"rounds","type":"number","description":"Rounds","required":false,"default":2}],"limits":{"max_executions":6,"budget_usd":5},"nodes":[{"id":"a","kind":"agent","agent":"builder","instructions":"Do it","outcomes":["done"]},{"id":"done","kind":"end","name":"done","result":"success"}],"edges":[{"from":"a","to":"done","on":"done"}]}

      ## get
      error: \`graph\`: \`get\` does not take it.
      \`get\` takes: \`shape\`, \`version\`."
    `);
  });
});
