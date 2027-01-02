import { describe, expect, it } from "vitest";
import type {
  ReaderInput,
  ReaderOutput,
} from "../../../src/features/feedback/domain/model/reaction-reading.ts";
import type { ReactionReaderGateway } from "../../../src/features/feedback/ports/out/reaction-reader.gateway.ts";
import { TryReactionReaderQuery } from "../../../src/features/feedback/queries/try-reaction-reader/try-reaction-reader.query.ts";
import { TryReactionReaderUseCase } from "../../../src/features/feedback/queries/try-reaction-reader/try-reaction-reader.use-case.ts";
import { doneTask, taskPorts } from "./fakes.ts";

class FakeReader implements ReactionReaderGateway {
  readonly calls: ReaderInput[] = [];
  async read(input: ReaderInput): Promise<ReaderOutput> {
    this.calls.push(input);
    return {
      reading: { task: "t_1", rating: "good", lesson: null, quote: "nice" },
      costUsd: 0.5,
    };
  }
}

const message = (uuid: string, at: string) => ({
  uuid,
  at,
  prevAt: null,
  text: "nice",
});

describe("TryReactionReaderUseCase", () => {
  it("calls the reader once per message with a candidate task and reports", async () => {
    const reader = new FakeReader();
    const useCase = new TryReactionReaderUseCase(
      taskPorts(doneTask()).findTaskChain,
      reader,
    );
    const report = await useCase.execute(
      new TryReactionReaderQuery(
        [
          {
            tasks: ["t_1"],
            messages: [
              message("u1", "2026-01-01T00:10:00.000Z"),
              message("u2", "2026-01-03T00:00:00.000Z"),
            ],
          },
        ],
        "haiku",
      ),
    );
    expect(reader.calls).toMatchObject([
      { text: "nice", model: "haiku", candidates: [{ id: "t_1" }] },
    ]);
    expect(report.ratings.good).toBe(1);
    expect(report.totalCostUsd).toBe(0.5);
  });
});
