import { describe, expect, it } from "vitest";
import { CreateTaskCommand } from "../../../src/core/task/commands/create-task/create-task.command.ts";
import { CreateTaskUseCase } from "../../../src/core/task/commands/create-task/create-task.use-case.ts";
import { InvalidTaskError } from "../../../src/core/task/domain/errors/invalid-task.error.ts";

function setup(over: { reason?: string; error?: string; deny?: boolean } = {}) {
  const calls: string[] = [];
  const changes: any[] = [];
  const port = (name: string, result: () => unknown) => ({
    execute: (_: unknown) => {
      calls.push(name);
      return result();
    },
  });
  const useCase = new CreateTaskUseCase(
    port("resolve", () => ({ agent: "worker" })) as any,
    port("check", () => over.reason ?? null) as any,
    { spec: () => ({ maxBudgetUsd: 5 }), root: { repoDir: "/r" } } as any,
    {
      taskWorkspace: () =>
        over.error ? { error: over.error } : { workspace: "/w" },
    } as any,
    port("facts", () => ({ budgetLeft: 3 })) as any,
    port("authorize", () =>
      over.deny ? Promise.reject(new Error("denied")) : Promise.resolve(),
    ) as any,
    {
      taskId: () => {
        calls.push("id");
        return "t_1";
      },
    } as any,
    {
      execute: (c: any) => {
        calls.push("change");
        changes.push(...c.changes);
      },
    } as any,
    { get: (id: string) => ({ id }) } as any,
  );
  const run = async (input = "do it", budget?: number) =>
    useCase.execute(
      new CreateTaskCommand(
        "boss" as any,
        "worker",
        input,
        "http",
        undefined,
        budget,
      ),
    );
  return { run, calls, changes };
}

describe("CreateTaskUseCase", () => {
  it("creates the task with the smallest budget and returns it", async () => {
    const s = setup();
    expect(await s.run()).toEqual({ id: "t_1" });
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
    expect(s.changes[0].budgetUsd).toBe(1);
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
