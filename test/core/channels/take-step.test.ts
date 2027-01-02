import { describe, expect, it } from "vitest";
import { TakeStepCommand } from "../../../src/features/channels/commands/take-step/take-step.command.ts";
import { TakeStepUseCase } from "../../../src/features/channels/commands/take-step/take-step.use-case.ts";
import { FindChannelsUseCase } from "../../../src/features/channels/queries/find-channels/find-channels.use-case.ts";
import { CHANNEL, channelWorld } from "./channel-world.ts";

function setup() {
  const world = channelWorld();
  const useCase = new TakeStepUseCase(
    new FindChannelsUseCase(
      world.findTaskChain,
      world.listSubtasks,
      world.listTeams,
      world.settings,
    ),
    world.repo,
  );
  const step = (toolCall = 0) =>
    useCase.execute(
      new TakeStepCommand("a", { context: "s1", turn: "t1", toolCall }),
    );
  return { world, step };
}

describe("TakeStepUseCase", () => {
  it("adds nothing when there are no messages", async () => {
    const { step } = setup();
    expect(await step()).toBeNull();
  });

  it("gives a mention in full once in a context", async () => {
    const { world, step } = setup();
    await world.seed("b", "@worker look\nthe details");
    const added = await step();
    expect(added?.channelId).toBe(CHANNEL);
    expect(added?.text).toContain("the details");
    expect(await step(1)).toBeNull();
  });

  it("gives the pending line for a post that mentions nobody, once", async () => {
    const { world, step } = setup();
    await world.seed("b", "a headline\nthe details");
    const added = await step();
    expect(added?.text).toContain("a headline");
    expect(added?.text).not.toContain("the details");
    expect(await step()).toBeNull();
  });

  it("gives a post older than the task as a headline only", async () => {
    const { world, step } = setup();
    await world.seed("b", "@a old news\nthe details", {
      createdAt: "2025-01-01T00:00:00.000Z",
    });
    const added = await step();
    expect(added?.text).toContain("old news");
    expect(added?.text).not.toContain("the details");
  });
});
