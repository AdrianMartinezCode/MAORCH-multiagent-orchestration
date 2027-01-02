import { describe, expect, it } from "vitest";
import { ConfirmReactionCommand } from "../../../src/features/feedback/commands/confirm-reaction/confirm-reaction.command.ts";
import { ConfirmReactionUseCase } from "../../../src/features/feedback/commands/confirm-reaction/confirm-reaction.use-case.ts";
import type { GiveFeedbackCommand } from "../../../src/features/feedback/commands/give-feedback/give-feedback.command.ts";
import { FeedbackNotFoundError } from "../../../src/features/feedback/domain/errors/feedback-not-found.error.ts";
import { NotAReactionError } from "../../../src/features/feedback/domain/errors/not-a-reaction.error.ts";
import type { Feedback } from "../../../src/features/feedback/domain/model/feedback.ts";
import type { GivenFeedback } from "../../../src/features/feedback/ports/in/give-feedback.port.ts";
import { aFeedback, FakeFeedbackRepository, FakePort } from "./fakes.ts";

const setup = (over: Partial<Feedback> = {}) => {
  const repo = new FakeFeedbackRepository();
  repo.seed({ source: "reaction", ...over });
  const give = new FakePort(
    async (_c: GiveFeedbackCommand): Promise<GivenFeedback> => ({
      feedback: aFeedback(),
      next: "ok",
    }),
  );
  const useCase = new ConfirmReactionUseCase(repo, give);
  const confirm = async (id = "fb_00000001") =>
    useCase.execute(new ConfirmReactionCommand(id));
  return { give, confirm };
};

describe("ConfirmReactionUseCase", () => {
  it("gives a good reaction again as the giver's own, with no triage", async () => {
    const { give, confirm } = setup({ rating: "good", givenBy: "boss" });
    await confirm();
    expect(give.calls).toMatchObject([
      {
        caller: "boss",
        taskId: "t_1",
        given: { rating: "good", source: "user", noTriage: true },
      },
    ]);
  });

  it("lets a bad reaction be triaged", async () => {
    const { give, confirm } = setup({ rating: "bad" });
    await confirm();
    expect(give.calls[0]?.given.noTriage).toBeFalsy();
  });

  it("refuses an unknown id", async () => {
    const { confirm } = setup();
    await expect(confirm("fb_none")).rejects.toThrow(FeedbackNotFoundError);
  });

  it("refuses feedback that is not a reaction", async () => {
    const { give, confirm } = setup({ source: "user" });
    await expect(confirm()).rejects.toThrow(NotAReactionError);
    expect(give.calls).toEqual([]);
  });
});
