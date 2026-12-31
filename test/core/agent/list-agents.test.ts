import { describe, expect, it } from "vitest";
import { ListAgentsQuery } from "../../../src/core/agent/queries/list-agents/list-agents.query.ts";
import { ListAgentsUseCase } from "../../../src/core/agent/queries/list-agents/list-agents.use-case.ts";

describe("ListAgentsUseCase", () => {
  const list = async (caller: string, from: string[], seen: unknown[] = []) =>
    new ListAgentsUseCase({
      specs: (ws?: string) => {
        seen.push(ws);
        return [{ id: "a", name: "A", acceptsTasksFrom: from }];
      },
    } as any).execute(new ListAgentsQuery(caller as any, "/repo"));

  it("says whether each agent accepts tasks from the caller", async () => {
    for (const [caller, from, accepts] of [
      ["boss", ["*"], true],
      ["boss", ["boss"], true],
      ["external:x", ["external:*"], true],
      ["boss", ["external:*"], false],
      ["boss", [], false],
    ] as const) {
      expect(await list(caller, [...from])).toMatchObject([
        { id: "a", name: "A", acceptsTasks: accepts },
      ]);
    }
  });

  it("passes the workspace to the definitions", async () => {
    const seen: unknown[] = [];
    await list("boss", [], seen);
    expect(seen).toEqual(["/repo"]);
  });
});
