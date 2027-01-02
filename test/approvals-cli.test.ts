// `approvals` and `approvals <id>`: a long argument is read whole.
import { describe, expect, it } from "vitest";
import { listPendingApprovalsCli } from "../src/adapters/in/cli/approval/list-pending-approvals.cli.ts";

const approval = {
  id: "a1",
  agent: "lead",
  action: "workflow",
  rule: "workflow_wide_scope/2",
  thread: "t-1",
  args: { name: "review-loop", texts: ["step a, instructions:", "  Line two"] },
};

const run = (...rest: string[]) => {
  const out: string[] = [];
  listPendingApprovalsCli.run(
    {
      approvals: { listPending: { execute: () => [approval] } },
      out: (line: string) => out.push(line),
    } as never,
    rest,
  );
  return out;
};

describe("approvals", () => {
  it("says where to read whole what the list leaves out", () => {
    expect(run()).toEqual([
      "a1  lead  workflow  (workflow_wide_scope/2, thread t-1)",
      "    read it whole before you decide: approvals a1",
    ]);
  });

  it("shows every argument of one, a line for each line of text", () => {
    expect(run("a1")).toEqual([
      "a1  lead  workflow  (workflow_wide_scope/2, thread t-1)",
      "name:",
      "  review-loop",
      "texts:",
      "  step a, instructions:",
      "    Line two",
    ]);
  });

  it("refuses an id that is not pending", () => {
    expect(() => run("nope")).toThrow("no pending approval nope");
  });
});
