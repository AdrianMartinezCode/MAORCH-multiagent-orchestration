// The reader of the `workflow` tool's arguments.
import { describe, expect, it } from "vitest";
import { readWorkflowCall } from "../../../src/features/workflows/adapters/in/turn/workflow.args.ts";

const graph = { name: "x" };
const problem = (args: Record<string, unknown>) => {
  const read = readWorkflowCall(args);
  expect(read).not.toHaveProperty("call");
  return (read as { error: string }).error;
};

describe("readWorkflowCall", () => {
  it.each([
    { action: "list" },
    { action: "list", query: "review" },
    { action: "get", shape: "s", version: 2 },
    { action: "check", graph },
    { action: "define", graph },
    { action: "define", graph, persistent: true, scope: "plugin:acme" },
    { action: "define", graph, persistent: true, scope: "global" },
    { action: "define", graph, shape: "s", version: 1 },
    { action: "persist", shape: "s", name: "n", scope: "project" },
  ])("reads $action %o", (args) => {
    expect(readWorkflowCall(args)).toEqual({ call: args });
  });

  it("takes a graph given as the JSON string of an object", () => {
    expect(
      readWorkflowCall({ action: "check", graph: JSON.stringify(graph) }),
    ).toEqual({ call: { action: "check", graph } });
  });

  it.each([
    [{ action: "get" }, ["shape"]],
    [{ action: "check", graph: "[1]" }, ["graph", "object"]],
    [{ action: "check", graph: "{oops" }, ["graph", "object"]],
    [{ action: "list", query: 3 }, ["query", "string"]],
    [{ action: "get", shape: "s", version: "2" }, ["version", "number"]],
    [{ action: "define", graph, persistent: "yes" }, ["persistent", "boolean"]],
    [
      { action: "define", graph, persistent: true, scope: "team" },
      ["scope", "project", "global", "plugin:"],
    ],
    [{ action: "define", graph, scope: "global" }, ["scope", "persistent"]],
    [{ action: "get", shape: "s", graph }, ["graph", "shape", "version"]],
  ] as const)("refuses %o, saying what is expected", (args, words) => {
    const error = problem(args);
    for (const word of words) expect(error.toLowerCase()).toContain(word);
  });

  it("names every problem at once", () => {
    const error = problem({ action: "persist", name: 1, colour: "red" });
    for (const word of ["shape", "name", "colour", "scope"]) {
      expect(error).toContain(word);
    }
  });

  it.each([{}, { action: "restart" }])("lists the actions for %o", (args) => {
    const error = problem(args);
    for (const action of [
      "list",
      "get",
      "check",
      "define",
      "persist",
      "start",
    ]) {
      expect(error).toContain(action);
    }
  });
});
