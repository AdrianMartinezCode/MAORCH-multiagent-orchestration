// Teams are read only to resolve a `team:<id>` address, and then once
// (ADR 0096). A call that names no team reads none.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventBus } from "../../../src/adapters/out/memory/event-bus.ts";
import { systemIds } from "../../../src/adapters/out/system/ids.ts";
import { systemClock } from "../../../src/adapters/out/system/system-clock.ts";
import { runTool } from "../../../src/core/engine/tool-call/run-tool.ts";
import { PostHumanMessageCommand } from "../../../src/core/message/commands/post-human-message/post-human-message.command.ts";
import { UnknownRecipientError } from "../../../src/core/message/domain/errors/unknown-recipient.error.ts";
import { ALLOW, World } from "../../chain/world.ts";
import { fsProject, projectDeps } from "../../support/agents.ts";
import { messageApi } from "../../support/tasks.ts";

let world: World;
beforeEach(() => {
  world = new World();
});
afterEach(() => world.cleanup());

/** A human post over the world's folders, and the team reads it will make. */
function human() {
  const project = fsProject(world.agentsDir);
  const { postHumanMessage } = messageApi({
    store: world.store,
    events: new EventBus(),
    clock: systemClock,
    ids: systemIds,
    ...projectDeps(project),
  });
  const reads = vi.spyOn(project.teams, "all");
  const post = (to: string) =>
    postHumanMessage.execute(new PostHumanMessageCommand(to, "hi"));
  return { post, reads };
}

/** One tool call of `lead`, with the team reads made during it. */
async function toolCall(name: string, args: Record<string, unknown>) {
  const { ctx, project } = world.context(ALLOW);
  const reads = vi.spyOn(project.teams, "all");
  const outcome = await runTool({ id: "c1", name, args }, ctx);
  return { outcome, ctx, reads };
}

describe("a human post reads the teams", () => {
  it("not at all for a plain agent id", () => {
    const { post, reads } = human();
    expect(post("writer")).toMatchObject({ to: "writer" });
    expect(reads).toHaveBeenCalledTimes(0);
  });

  it("once for team:<id>, and queues for the lead with the team", () => {
    const { post, reads } = human();
    expect(post("team:docs")).toMatchObject({ to: "writer", team: "docs" });
    expect(reads).toHaveBeenCalledTimes(1);
  });

  it("and throws UnknownRecipientError for an unknown team", () => {
    const { post } = human();
    expect(() => post("team:nope")).toThrow(UnknownRecipientError);
    expect(() => post("team:nope")).toThrow("unknown team 'nope'");
  });
});

describe("send_message reads the teams", () => {
  const send = (to: string) => toolCall("send_message", { to, body: "hi" });

  it("not at all for a plain agent id", async () => {
    const { ctx, reads } = await send("writer");
    expect(ctx.outgoing).toMatchObject([{ to: "writer" }]);
    expect(reads).toHaveBeenCalledTimes(0);
  });

  it("once for team:<id>, and sends to the lead with the team", async () => {
    const { ctx, reads } = await send("team:docs");
    expect(ctx.outgoing).toMatchObject([{ to: "writer", team: "docs" }]);
    expect(reads).toHaveBeenCalledTimes(1);
  });

  it("and answers an error for an unknown team", async () => {
    const { outcome, ctx } = await send("team:nope");
    expect(outcome.content).toBe("error: unknown team 'nope'");
    expect(ctx.outgoing).toEqual([]);
  });
});

describe("create_task reads the teams", () => {
  const create = (agent: string) =>
    toolCall("create_task", { agent, input: "Write the guide" });

  it("not at all for a plain agent id", async () => {
    const { ctx, reads } = await create("writer");
    expect(ctx.taskOps).toMatchObject([{ op: "create", agent: "writer" }]);
    expect(reads).toHaveBeenCalledTimes(0);
  });

  it("once for team:<id>, and creates the lead's task with the team", async () => {
    const { ctx, reads } = await create("team:docs");
    expect(ctx.taskOps).toMatchObject([
      { op: "create", agent: "writer", team: "docs" },
    ]);
    expect(reads).toHaveBeenCalledTimes(1);
  });

  it("and answers an error for an unknown team", async () => {
    const { outcome, ctx } = await create("team:nope");
    expect(outcome.content).toBe("error: unknown team 'nope'");
    expect(ctx.taskOps).toEqual([]);
  });
});

describe("a tool call that names no address", () => {
  it("does not read the teams", async () => {
    const { outcome, reads } = await toolCall("list_tasks", {});
    expect(outcome.content).not.toMatch(/^error:/);
    expect(reads).toHaveBeenCalledTimes(0);
  });
});
