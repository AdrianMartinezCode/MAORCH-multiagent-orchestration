import { describe, expectTypeOf, it } from "vitest";
import type { Action } from "../src/core/gate/domain/model/action.ts";
import type { GateResult } from "../src/core/gate/domain/model/gate-result.ts";
import type { Message } from "../src/core/message/domain/model/message.ts";
import type { ModelEvent } from "../src/core/model/domain/model/model-call.ts";

describe("shared types", () => {
  it("narrow on their discriminants", () => {
    const action = { kind: "send_message", to: "writer", body: "hi" } as Action;
    if (action.kind === "send_message") {
      expectTypeOf(action.to).toEqualTypeOf<string>();
    }

    const event = { type: "text", text: "ok" } as ModelEvent;
    if (event.type === "tool_call") {
      expectTypeOf(event.call.args).toEqualTypeOf<Record<string, unknown>>();
    }

    expectTypeOf<GateResult["decision"]>().toEqualTypeOf<
      "allow" | "deny" | "ask"
    >();
    expectTypeOf<Message["from"]>().toEqualTypeOf<string>();
  });
});
