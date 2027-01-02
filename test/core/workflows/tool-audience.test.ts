// Who is offered the `workflow` tool.
import { expect, it } from "vitest";
import { offersWorkflowTool } from "../../../src/features/workflows/domain/model/tool-audience.ts";

const spec = (workflows: string[] = []) => ({
  id: "lead",
  workflows: workflows.map((name) => ({ name }) as never),
});
const other = (id: string, acceptsTasks: boolean) => ({ id, acceptsTasks });

it("offers the tool to an agent with workflows or with another that accepts tasks", () => {
  expect(offersWorkflowTool(spec(["x"]), [])).toBe(true);
  expect(offersWorkflowTool(spec(), [other("builder", true)])).toBe(true);
  expect(
    offersWorkflowTool(spec(), [other("lead", true), other("scribe", false)]),
  ).toBe(false);
});
