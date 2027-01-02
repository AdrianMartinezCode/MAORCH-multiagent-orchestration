import { describe, expect, it } from "vitest";
import { ReadChannelCommand } from "../../../src/features/channels/commands/read-channel/read-channel.command.ts";
import { ReadChannelUseCase } from "../../../src/features/channels/commands/read-channel/read-channel.use-case.ts";
import { TakeStepCommand } from "../../../src/features/channels/commands/take-step/take-step.command.ts";
import { TakeStepUseCase } from "../../../src/features/channels/commands/take-step/take-step.use-case.ts";
import { ChannelRefusedError } from "../../../src/features/channels/domain/errors/channel-refused.error.ts";
import { UnknownPostError } from "../../../src/features/channels/domain/errors/unknown-post.error.ts";
import { FindChannelsUseCase } from "../../../src/features/channels/queries/find-channels/find-channels.use-case.ts";
import { channelWorld } from "./channel-world.ts";

function setup() {
  const world = channelWorld();
  const find = new FindChannelsUseCase(
    world.findTaskChain,
    world.listSubtasks,
    world.listTeams,
    world.settings,
  );
  const useCase = new ReadChannelUseCase(find, world.repo);
  const takeStep = new TakeStepUseCase(find, world.repo);
  const read = (what?: ReadChannelCommand["what"], taskId = "a") =>
    useCase.execute(new ReadChannelCommand(taskId, "s1", what));
  const seqs = async (what?: ReadChannelCommand["what"]) =>
    (await read(what)).messages.map((m) => m.seq);
  const step = () =>
    takeStep.execute(
      new TakeStepCommand("a", { context: "s1", turn: "t1", toolCall: 0 }),
    );
  return { world, read, seqs, step };
}

describe("ReadChannelUseCase", () => {
  it("reads what is pending and new replies to own posts, then nothing", async () => {
    const { world, seqs, step } = setup();
    const mine = await world.seed("a", "my question");
    const other = await world.seed("b", "news");
    await world.seed("b", "answer", { replyTo: mine.id });
    await world.seed("lead", "not for me", { replyTo: other.id });
    expect(await seqs()).toEqual([2, 3]);
    expect(await step()).toBeNull();
    expect(await seqs()).toEqual([]);
  });

  it("reads every message with all", async () => {
    const { world, seqs } = setup();
    await world.seed("a", "mine");
    await world.seed("b", "theirs");
    await seqs();
    expect(await seqs({ all: true })).toEqual([1, 2]);
  });

  it("reads a thread without marking earlier unread posts as read", async () => {
    const { world, seqs } = setup();
    await world.seed("b", "first");
    const post = await world.seed("b", "second");
    await world.seed("lead", "answer", { replyTo: post.id });
    expect(await seqs({ thread: 3 })).toEqual([2, 3]);
    expect(await seqs()).toContain(1);
  });

  it("lists the numbers of the tainted messages", async () => {
    const { world, read } = setup();
    await world.seed("b", "clean");
    await world.seed("b", "from outside", { tainted: true });
    expect((await read()).tainted).toEqual([2]);
  });

  it("refuses no channel, a channel of others and an unknown number", async () => {
    const { world, read } = setup();
    world.add("alone", "worker");
    await expect(read({}, "alone")).rejects.toThrow(ChannelRefusedError);
    await expect(read({ channel: "task:sub" })).rejects.toThrow(
      ChannelRefusedError,
    );
    await expect(read({ thread: 9 })).rejects.toThrow(UnknownPostError);
  });
});
