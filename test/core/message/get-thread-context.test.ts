import { describe, expect, it } from "vitest";
import type { ThreadReader } from "../../../src/core/message/ports/out/thread.reader.ts";
import { GetThreadContextQuery } from "../../../src/core/message/queries/get-thread-context/get-thread-context.query.ts";
import { GetThreadContextUseCase } from "../../../src/core/message/queries/get-thread-context/get-thread-context.use-case.ts";
import { aMessage } from "../fakes/a-message.ts";

describe("GetThreadContext", () => {
  it("returns the message's thread and hops with that thread's turns and taint", () => {
    const threads: Pick<ThreadReader, "threadTurns" | "threadTainted"> = {
      threadTurns: (thread) => (thread === "inbox" ? 3 : 0),
      threadTainted: (thread) => thread === "inbox",
    };
    const get = new GetThreadContextUseCase(threads);
    const tainted = aMessage({ thread: "inbox", hops: 2 });
    expect(get.execute(new GetThreadContextQuery(tainted))).toEqual({
      id: "inbox",
      hops: 2,
      turns: 3,
      tainted: true,
    });
    expect(get.execute(new GetThreadContextQuery(aMessage()))).toEqual({
      id: "chat",
      hops: 0,
      turns: 0,
      tainted: false,
    });
  });
});
