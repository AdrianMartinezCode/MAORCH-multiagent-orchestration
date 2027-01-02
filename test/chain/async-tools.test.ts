// A feature tool's `prepare` and `execute` may answer with a Promise; the chain
// awaits it and treats it as it treats a synchronous answer.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RefusedError } from "../../src/core/shared/refused.error.ts";
import { registry } from "../../src/features/registry.ts";
import { World } from "./world.ts";

let world: World;
beforeEach(() => {
  world = new World();
});
afterEach(() => {
  vi.restoreAllMocks();
  world.cleanup();
});

type Method = "prepare" | "execute";
const replace = (method: Method, impl: (...args: never[]) => unknown) => {
  const tool = registry.tools.get("create_task");
  if (!tool) throw new Error("no tool create_task");
  const spy = vi.spyOn(tool as Required<typeof tool>, method);
  spy.mockImplementation(impl as never);
  return spy;
};
const run = () =>
  world.call("create_task", { agent: "writer", input: "do it" });
const refuse = () => {
  throw new RefusedError("no such thing", "invalid");
};

describe("async feature tools", () => {
  it("answers with the string an async execute resolves to", async () => {
    replace("execute", async () => "resolved text");
    expect(JSON.stringify((await run()).outcome)).toContain("resolved text");
  });

  it("gives execute the action an async prepare rewrote", async () => {
    replace("prepare", async (action: object) => ({
      action: { ...action, input: "rewritten" },
    }));
    const execute = replace("execute", () => "ok");
    await run();
    expect(execute.mock.calls[0]?.[0]).toMatchObject({ input: "rewritten" });
  });

  it.each<Method>(["prepare", "execute"])(
    "ends a DomainError rejected by %s as a sync throw does",
    async (method) => {
      const spy = replace(method, refuse);
      const thrown = (await run()).outcome;
      spy.mockImplementation((async () => refuse()) as never);
      const rejected = (await run()).outcome;
      expect(JSON.stringify(rejected)).toContain("error: no such thing");
      expect(rejected).toEqual(thrown);
    },
  );

  it.each<Method>(["prepare", "execute"])(
    "rejects the call when %s rejects with another error",
    async (method) => {
      replace(method, async () => {
        throw new Error("boom");
      });
      await expect(run()).rejects.toThrow("boom");
    },
  );
});
