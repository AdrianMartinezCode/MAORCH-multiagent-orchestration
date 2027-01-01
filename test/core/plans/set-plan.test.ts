import { describe, expect, it } from "vitest";
import type { CheckAgentExistsPort } from "../../../src/core/agent/ports/in/check-agent-exists.port.ts";
import { readDraft } from "../../../src/features/plans/adapters/in/turn/plan.args.ts";
import { SetPlanCommand } from "../../../src/features/plans/commands/set-plan/set-plan.command.ts";
import { SetPlanUseCase } from "../../../src/features/plans/commands/set-plan/set-plan.use-case.ts";
import { InvalidPlanError } from "../../../src/features/plans/domain/errors/invalid-plan.error.ts";
import { systemClock } from "../../clock.ts";
import { settings, world } from "./fakes.ts";

const draft = {
  size: "small",
  rationale: "r",
  steps: [{ id: "a", template: "build", title: "A" }],
};

function setup() {
  const w = world();
  const agentExists: CheckAgentExistsPort = {
    execute: ({ id }) => id === "builder",
  };
  const useCase = new SetPlanUseCase(
    w.plans,
    w.findTaskChain,
    w.listSubtasks,
    w.recordTaskEvent,
    agentExists,
    { run: (work) => work() },
    systemClock,
  );
  // As the tool does: read the arguments, then ask the use case.
  const set = (args: Record<string, unknown>) => {
    const read = readDraft(args);
    if ("errors" in read) throw new InvalidPlanError(read.errors);
    return useCase.execute(
      new SetPlanCommand("t_root", "ship", settings, "lead", read.draft),
    );
  };
  return { ...w, set };
}

function problems(run: () => unknown): string[] {
  try {
    run();
  } catch (err) {
    if (err instanceof InvalidPlanError) return err.problems;
    throw err;
  }
  throw new Error("nothing thrown");
}

describe("SetPlanUseCase", () => {
  it("stores v1 with the approval from policy and by, then records plan.updated", () => {
    const { set, plans, events } = setup();
    const result = set(draft);
    expect(result).toMatchObject({
      outcome: "stored",
      view: { task: "t_root", version: 1, approval: "pending" },
    });
    expect(plans.get("t_root")).toMatchObject({
      workflow: "ship",
      version: 1,
      approval: "pending",
    });
    expect(plans.get("t_root")?.revisions[0]?.by).toBe("lead");
    expect(events).toEqual([
      {
        taskId: "t_root",
        type: "plan.updated",
        data: { version: 1, approval: "pending", by: "lead" },
        storedVersion: 1,
      },
    ]);
  });

  it("answers unchanged for the same draft again, storing and recording nothing", () => {
    const { set, plans, events } = setup();
    set(draft);
    expect(set(draft)).toMatchObject({
      outcome: "unchanged",
      view: { version: 1 },
    });
    expect(plans.get("t_root")?.revisions).toHaveLength(1);
    expect(events).toHaveLength(1);
  });

  it("refuses a badly shaped draft with every problem, storing nothing", () => {
    const { set, plans, events } = setup();
    const found = problems(() => set({ steps: [] }));
    expect(found).toHaveLength(3);
    expect(found.join("\n")).toMatch(/'size'[\s\S]*'rationale'[\s\S]*'steps'/);
    expect(plans.get("t_root")).toBeNull();
    expect(events).toEqual([]);
  });

  it("refuses a draft that fails the checks with every problem, storing nothing", () => {
    const { set, plans, events } = setup();
    const steps = [{ id: "a", template: "nope", title: "A", agent: "ghost" }];
    expect(problems(() => set({ ...draft, size: "huge", steps }))).toEqual([
      expect.stringContaining("size 'huge'"),
      expect.stringContaining("template 'nope'"),
      expect.stringContaining("agent 'ghost' does not exist"),
    ]);
    expect(plans.get("t_root")).toBeNull();
    expect(events).toEqual([]);
  });
});
