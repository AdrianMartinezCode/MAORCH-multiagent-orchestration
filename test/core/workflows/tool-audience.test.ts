// Who is offered the `workflow` tool.
import { expect, it } from "vitest";
import { offersWorkflowTool } from "../../../src/features/workflows/domain/model/tool-audience.ts";

const named = (from: "agent" | "team", teamRole?: "lead" | "member") => ({
  workflows: [{ name: "x", from }],
  ...(teamRole && { teamRole }),
});
const nobody = () => false;

it("offers the tool to an agent with a recommended workflow or with somebody to hand a task to", () => {
  expect(offersWorkflowTool(named("agent"), nobody)).toBe(true);
  expect(offersWorkflowTool(named("team", "lead"), nobody)).toBe(true);
  expect(offersWorkflowTool({}, () => true)).toBe(true);
  expect(offersWorkflowTool({}, nobody)).toBe(false);
});

it("does not take the workflow of a member's team for a recommendation", () => {
  expect(offersWorkflowTool(named("team", "member"), nobody)).toBe(false);
});
