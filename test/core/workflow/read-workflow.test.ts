import { describe, expect, it, vi } from "vitest";
import type { Workflow } from "../../../src/core/workflow/domain/model/workflow.ts";
import { renderRouter } from "../../../src/core/workflow/domain/model/workflow-router.ts";
import { ReadWorkflowQuery } from "../../../src/core/workflow/queries/read-workflow/read-workflow.query.ts";
import { ReadWorkflowUseCase } from "../../../src/core/workflow/queries/read-workflow/read-workflow.use-case.ts";
import { devChange } from "./fakes.ts";

const attached = [{ name: "dev-change", dir: "/w/dev-change" }];

const fake = (found: Workflow | undefined = devChange) => ({
  workflowAt: vi.fn((_dir: string, _path: string, _agentsDir: string) => found),
  workflowFile: vi.fn((_wf: Workflow, file: string) => {
    if (file !== "spec.md") throw new Error(`no file '${file}'`);
    return "Text of spec.";
  }),
});

describe("ReadWorkflowUseCase", () => {
  it("gives the router of a sub-workflow under the attached root's folder", () => {
    const workflows = fake();
    const got = new ReadWorkflowUseCase(workflows, "/agents").execute(
      new ReadWorkflowQuery(attached, "dev-change/hotfix"),
    );
    expect(got).toBe(renderRouter(devChange, "dev-change/hotfix"));
    expect(workflows.workflowAt).toHaveBeenCalledWith(
      "/w/dev-change",
      "dev-change/hotfix",
      "/agents",
    );
  });

  it("gives one file of the workflow", () => {
    const got = new ReadWorkflowUseCase(fake(), "/agents").execute(
      new ReadWorkflowQuery(attached, "dev-change", "spec.md"),
    );
    expect(got).toBe("Text of spec.");
  });

  it("refuses a workflow the agent has not attached, without reading it", () => {
    const workflows = fake();
    const useCase = new ReadWorkflowUseCase(workflows, "/agents");
    expect(useCase.execute(new ReadWorkflowQuery(attached, "other/x"))).toBe(
      "error: no workflow 'other/x'",
    );
    expect(
      useCase.execute(new ReadWorkflowQuery(undefined, "dev-change")),
    ).toBe("error: no workflow 'dev-change'");
    expect(workflows.workflowAt).not.toHaveBeenCalled();
  });

  it("refuses a sub-workflow that is not there", () => {
    const workflows = { ...fake(), workflowAt: () => undefined };
    const got = new ReadWorkflowUseCase(workflows, "/agents").execute(
      new ReadWorkflowQuery(attached, "dev-change/none"),
    );
    expect(got).toBe("error: no workflow 'dev-change/none'");
  });

  it("answers a failed read with its message", () => {
    const got = new ReadWorkflowUseCase(fake(), "/agents").execute(
      new ReadWorkflowQuery(attached, "dev-change", "nope.md"),
    );
    expect(got).toBe("error: no file 'nope.md'");
  });
});
