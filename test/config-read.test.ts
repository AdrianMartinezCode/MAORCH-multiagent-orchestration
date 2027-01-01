import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { configRead } from "../src/adapters/out/definitions/config-read.ts";
import { FsWorkflowRepository } from "../src/adapters/out/definitions/fs-workflow.repository.ts";
import { AgentConfigError } from "../src/core/shared/agent-config.error.ts";

it("a workflow file that cannot be read is that folder's error", () => {
  const root = mkdtempSync(join(tmpdir(), "config-read-"));
  const dir = join(root, "workflows", "broken");
  // A folder in place of the file: reading it fails for every user, root too.
  mkdirSync(join(dir, "workflow.md"), { recursive: true });
  const workflows = new FsWorkflowRepository(join(root, "agents"));
  expect(() => workflows.workflow(dir)).toThrow(AgentConfigError);
  expect(() => workflows.workflowSteps(dir)).toThrow(AgentConfigError);
});

it("a bug is not turned into a broken file", () => {
  const bug = new TypeError("undefined is not a function");
  expect(() =>
    configRead("/x", () => {
      throw bug;
    }),
  ).toThrow(bug);
});
