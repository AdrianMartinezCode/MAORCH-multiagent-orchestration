import { describe, expect, it } from "vitest";
import { AgentEntry } from "../../../src/core/agent/domain/model/agent-entry.ts";
import type { Caller } from "../../../src/core/domain/caller.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";

describe("AgentEntry.of", () => {
  const accepts = (acceptsTasksFrom: string[], caller: Caller) =>
    AgentEntry.of(anAgentSpec({ acceptsTasksFrom }), caller).acceptsTasks;

  it("accepts any caller, agent or external, with `*`", () => {
    expect(accepts(["*"], "lead")).toBe(true);
    expect(accepts(["*"], "external:term")).toBe(true);
  });

  it("accepts only external callers with `external:*`", () => {
    expect(accepts(["external:*"], "external:term")).toBe(true);
    expect(accepts(["external:*"], "lead")).toBe(false);
  });

  it("accepts a named caller and not another", () => {
    expect(accepts(["lead"], "lead")).toBe(true);
    expect(accepts(["lead"], "other")).toBe(false);
  });

  it("accepts nobody without acceptsTasksFrom or with an empty list", () => {
    expect(AgentEntry.of(anAgentSpec(), "lead").acceptsTasks).toBe(false);
    expect(accepts([], "lead")).toBe(false);
  });

  it("copies the optional fields the spec has", () => {
    const spec = anAgentSpec({
      description: "Does work",
      workspace: "/repo",
      workspaces: ["/repo", "/other"],
      team: "core",
      teamRole: "lead",
    });
    expect(AgentEntry.of(spec, "lead")).toEqual({
      id: "worker",
      name: "Worker",
      description: "Does work",
      acceptsTasks: false,
      workspace: "/repo",
      workspaces: ["/repo", "/other"],
      team: "core",
      teamRole: "lead",
    });
  });

  it("leaves out the optional fields the spec lacks", () => {
    expect(AgentEntry.of(anAgentSpec(), "lead")).toStrictEqual({
      id: "worker",
      name: "Worker",
      acceptsTasks: false,
    });
  });
});
