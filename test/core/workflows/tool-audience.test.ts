// Who is offered the `workflow` tool.
import { expect, it } from "vitest";
import { offersWorkflowTool } from "../../../src/features/workflows/domain/model/tool-audience.ts";

const spec = (inPrompt?: boolean) => ({
  workflows: inPrompt === undefined ? [] : [{ name: "x", inPrompt } as never],
});

it("offers the tool to an agent with a recommended workflow or with somebody to hand a task to", () => {
  expect(offersWorkflowTool(spec(true), () => false)).toBe(true);
  expect(offersWorkflowTool(spec(), () => true)).toBe(true);
  expect(offersWorkflowTool(spec(), () => false)).toBe(false);
});

it("does not take the workflow of a member's team for a recommendation", () => {
  expect(offersWorkflowTool(spec(false), () => false)).toBe(false);
});
