import { expect, it } from "vitest";
import { workspaceRefusal } from "../../../src/core/agent/domain/model/task-workspace.ts";

const inFolder = { id: "worker", route: "claude-code" } as const;
const noFolder = { id: "worker", route: "provider" } as const;

it("refuses an agent with no default workspace when none is asked for", () => {
  expect(workspaceRefusal(inFolder, undefined)).toBe(
    "agent 'worker' has no default workspace; name one of its workspaces",
  );
});

it("refuses a folder for an agent that does not work in one", () => {
  expect(workspaceRefusal(noFolder, "sub")).toBe(
    "agent 'worker' does not work in a folder",
  );
});

it("refuses nothing else", () => {
  expect(workspaceRefusal(inFolder, "sub")).toBeNull();
  expect(
    workspaceRefusal({ ...inFolder, workspace: "/repo" }, undefined),
  ).toBeNull();
  expect(workspaceRefusal(noFolder, undefined)).toBeNull();
});
