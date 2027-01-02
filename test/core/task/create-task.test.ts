import { describe, expect, it } from "vitest";
import type { Effort } from "../../../src/core/agent/domain/model/agent-spec.ts";
import { CreateTaskCommand } from "../../../src/core/task/commands/create-task/create-task.command.ts";
import { CreateTaskUseCase } from "../../../src/core/task/commands/create-task/create-task.use-case.ts";
import { InvalidTaskError } from "../../../src/core/task/domain/errors/invalid-task.error.ts";
import type { TaskChange } from "../../../src/core/task/domain/model/task-change.ts";
import { aTask } from "../fakes/a-task.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { FakeIds } from "../fakes/fake-ids.ts";

function setup(over: { reason?: string; error?: string; deny?: boolean } = {}) {
  const calls: string[] = [];
  const changes: TaskChange[] = [];
  const useCase = new CreateTaskUseCase(
    {
      execute: () => {
        calls.push("resolve");
        return { agent: "worker" };
      },
    },
    {
      execute: () => {
        calls.push("check");
        if (over.reason) throw new InvalidTaskError(over.reason);
      },
    },
    { execute: ({ id }) => anAgentSpec({ id, maxBudgetUsd: 5 }) },
    {
      execute: () => {
        if (over.error) throw new InvalidTaskError(over.error);
        return { workspace: "/w" };
      },
    },
    {
      execute: () => {
        calls.push("facts");
        return { budgetLeft: 3 };
      },
    },
    {
      execute: async () => {
        calls.push("authorize");
        if (over.deny) throw new Error("denied");
      },
    },
    new FakeIds(() => calls.push("id")),
    {
      execute: (c) => {
        calls.push("change");
        changes.push(...c.changes);
      },
    },
    { get: (id) => aTask({ id }) },
  );
  const run = async (
    input = "do it",
    budget?: number,
    effort?: Effort,
    requested?: number,
  ) =>
    useCase.execute(
      new CreateTaskCommand(
        "boss",
        "worker",
        input,
        undefined,
        budget,
        effort,
        requested,
      ),
    );
  return { run, calls, changes };
}

describe("CreateTaskUseCase", () => {
  it("creates the task with the smallest budget and returns it", async () => {
    const s = setup();
    expect(await s.run()).toEqual(aTask({ id: "t_1" }));
    expect(s.changes).toMatchObject([
      {
        op: "create",
        id: "t_1",
        agent: "worker",
        input: "do it",
        requestedBy: "boss",
        budgetUsd: 3,
        workspace: "/w",
      },
    ]);
  });

  it("checks in order, and takes the id only once allowed", async () => {
    const s = setup();
    await s.run();
    expect(s.calls).toEqual([
      "resolve",
      "check",
      "facts",
      "authorize",
      "id",
      "change",
    ]);
  });

  it("says why the action check or the workspace refused", async () => {
    await expect(setup({ reason: "no" }).run()).rejects.toThrow("no");
    await expect(setup({ error: "bad dir" }).run()).rejects.toThrow("bad dir");
  });

  it("takes a command budget below the other caps", async () => {
    const s = setup();
    await s.run("do it", 1);
    expect(s.changes[0]).toMatchObject({ budgetUsd: 1 });
  });

  it("takes a requested budget below the other caps and remembers it", async () => {
    const s = setup();
    await s.run("do it", 2, undefined, 1);
    expect(s.changes[0]).toMatchObject({
      budgetUsd: 1,
      requestedBudgetUsd: 1,
    });
  });

  it("never raises the budget for a requested one, but remembers it", async () => {
    const s = setup();
    await s.run("do it", undefined, undefined, 100);
    expect(s.changes[0]).toMatchObject({
      budgetUsd: 3,
      requestedBudgetUsd: 100,
    });
  });

  it("remembers the requested budget only, not the command budget", async () => {
    const s = setup();
    await s.run("do it", 1);
    await s.run("do it", 1, undefined, 2);
    expect(s.changes[0]).not.toHaveProperty("requestedBudgetUsd");
    expect(s.changes[1]).toMatchObject({
      budgetUsd: 1,
      requestedBudgetUsd: 2,
    });
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    "refuses a requested budget of %s and creates nothing",
    async (requested) => {
      const s = setup();
      const run = s.run("do it", undefined, undefined, requested);
      await expect(run).rejects.toThrow(InvalidTaskError);
      await expect(run).rejects.toThrow("budget_usd must be a positive number");
      expect(s.calls).not.toContain("change");
    },
  );

  it("creates the task with the command's effort", async () => {
    const s = setup();
    await s.run("do it", undefined, "high");
    expect(s.changes[0]).toMatchObject({ effort: "high" });
  });

  it("refuses blank input before anything else", async () => {
    const s = setup();
    await expect(s.run("  ")).rejects.toThrow("input is empty");
    expect(s.calls).toEqual([]);
  });

  it("refuses what the action check or the workspace refuses", async () => {
    for (const over of [{ reason: "no" }, { error: "bad dir" }]) {
      const s = setup(over);
      await expect(s.run()).rejects.toThrow(InvalidTaskError);
      expect(s.calls).not.toContain("change");
    }
  });

  it("takes no id and changes nothing when denied", async () => {
    const s = setup({ deny: true });
    await expect(s.run()).rejects.toThrow("denied");
    expect(s.calls).not.toContain("id");
    expect(s.calls).not.toContain("change");
  });
});
