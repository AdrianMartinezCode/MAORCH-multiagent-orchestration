import { describe, expect, it, vi } from "vitest";
import { executeWorkflow } from "../../../src/core/engine/workflow-tools/execute-workflow.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import { UnreadableWorkflowError } from "../../../src/core/workflow/domain/errors/unreadable-workflow.error.ts";
import { WorkflowFileNotFoundError } from "../../../src/core/workflow/domain/errors/workflow-file-not-found.error.ts";
import { WorkflowNotFoundError } from "../../../src/core/workflow/domain/errors/workflow-not-found.error.ts";
import type { Workflow } from "../../../src/core/workflow/domain/model/workflow.ts";
import {
  renderRouter,
  workflowFileEntry,
} from "../../../src/core/workflow/domain/model/workflow-router.ts";
import { ReadWorkflowQuery } from "../../../src/core/workflow/queries/read-workflow/read-workflow.query.ts";
import { ReadWorkflowUseCase } from "../../../src/core/workflow/queries/read-workflow/read-workflow.use-case.ts";
import { devChange } from "./fakes.ts";

const attached = [{ name: "dev-change", dir: "/w/dev-change" }];

const fake = (found: Workflow | undefined = devChange) => ({
  workflowAt: vi.fn((_dir: string, _path: string, _agentsDir: string) => found),
  workflowFile: vi.fn((wf: Workflow, file: string) => {
    if (file !== "spec.md") return workflowFileEntry(wf, file).path;
    return "Text of spec.";
  }),
});

type Reads = ConstructorParameters<typeof ReadWorkflowUseCase>[0];

/** The answer of the `read_workflow` tool over `workflows`. */
const tool = (workflows: Reads, workflow: string, file?: string) => {
  const readWorkflow = new ReadWorkflowUseCase(workflows, "/agents");
  const action = { kind: "read_workflow", workflow, ...(file && { file }) };
  const ctx = { readWorkflow, spec: { workflows: attached } };
  // The tool reads only the action and the context.
  const run = executeWorkflow as unknown as (a: object, c: object) => string;
  return run(action, ctx);
};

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
    for (const query of [
      new ReadWorkflowQuery(attached, "other/x"),
      new ReadWorkflowQuery(undefined, "dev-change"),
    ]) {
      expect(() => useCase.execute(query)).toThrow(WorkflowNotFoundError);
    }
    expect(workflows.workflowAt).not.toHaveBeenCalled();
    expect(tool(workflows, "other/x")).toBe("error: no workflow 'other/x'");
  });

  it("refuses a sub-workflow that is not there", () => {
    const workflows = { ...fake(), workflowAt: () => undefined };
    expect(tool(workflows, "dev-change/none")).toBe(
      "error: no workflow 'dev-change/none'",
    );
  });

  it("refuses a file that is not there", () => {
    const useCase = new ReadWorkflowUseCase(fake(), "/agents");
    const query = new ReadWorkflowQuery(attached, "dev-change", "nope.md");
    expect(() => useCase.execute(query)).toThrow(WorkflowFileNotFoundError);
    expect(tool(fake(), "dev-change", "nope.md")).toBe(
      `error: workflow ${devChange.name} has no file 'nope.md'`,
    );
    expect(tool(fake(), "dev-change", "../x.md")).toBe(
      `error: '../x.md' is not a file of workflow ${devChange.name}: use a relative .md path from its router`,
    );
  });

  it("refuses an unreadable folder with its own words", () => {
    const workflows = {
      ...fake(),
      workflowAt: () => {
        throw new AgentConfigError("/w/WORKFLOW.md", null, "not found");
      },
    };
    const useCase = new ReadWorkflowUseCase(workflows, "/agents");
    const query = new ReadWorkflowQuery(attached, "dev-change");
    expect(() => useCase.execute(query)).toThrow(UnreadableWorkflowError);
    expect(tool(workflows, "dev-change")).toBe(
      "error: /w/WORKFLOW.md: not found",
    );
  });

  it("does not turn a bug into text", () => {
    const workflows = {
      ...fake(),
      workflowAt: () => {
        throw new TypeError("bug");
      },
    };
    expect(() => tool(workflows, "dev-change")).toThrow(TypeError);
  });
});
