import { describe, expect, it } from "vitest";
import type {
  ModelRequest,
  RouteContext,
} from "../../../src/core/model/domain/model/model-call.ts";
import {
  chainOrder,
  chainQueue,
  estimateTokens,
  skipReason,
} from "../../../src/core/model/domain/model/model-chain.ts";
import type { Unavailable } from "../../../src/core/model/domain/model/model-health.ts";
import { nameKind } from "../../../src/core/model/domain/model/model-name.ts";
import {
  pickRoute,
  ruleMatches,
} from "../../../src/core/model/domain/model/model-route.ts";
import { parseModelsConfig } from "../../../src/core/model/domain/model/models-config.ts";

const req = (over: Partial<ModelRequest> = {}): ModelRequest => ({
  model: "x",
  messages: [{ role: "user", content: "hi" }],
  tools: [],
  ...over,
});

const tools = [{ name: "t", description: "d", parameters: {} }];

describe("estimateTokens", () => {
  it("counts characters of tool schemas and message contents over 4, rounded up", () => {
    const content = "x".repeat(400);
    expect(estimateTokens(req({ messages: [{ role: "user", content }] }))).toBe(
      101,
    );
    const chars = JSON.stringify(tools).length + content.length;
    expect(
      estimateTokens(req({ tools, messages: [{ role: "user", content }] })),
    ).toBe(Math.ceil(chars / 4));
  });

  it("counts the tool calls of non-tool messages", () => {
    const toolCalls = [{ id: "1", name: "t", args: { q: "x".repeat(40) } }];
    const chars = "[]".length + JSON.stringify(toolCalls).length;
    expect(
      estimateTokens(
        req({ messages: [{ role: "assistant", content: "", toolCalls }] }),
      ),
    ).toBe(Math.ceil(chars / 4));
  });
});

describe("chainOrder", () => {
  it("keeps the order under priority", () => {
    expect(chainOrder(["a", "b", "c"], "priority", 2)).toEqual(["a", "b", "c"]);
  });

  it("starts at call modulo length under round-robin", () => {
    const members = ["a", "b", "c"];
    expect(chainOrder(members, "round-robin", 0)).toEqual(["a", "b", "c"]);
    expect(chainOrder(members, "round-robin", 1)).toEqual(["b", "c", "a"]);
    expect(chainOrder(members, "round-robin", 5)).toEqual(["c", "a", "b"]);
  });
});

describe("skipReason", () => {
  const cooling: Unavailable = { reason: "cooling", until: 500 };

  it("skips a member without tools when the request has tools", () => {
    expect(skipReason({ tools: false }, req({ tools }), 1, undefined)).toEqual({
      reason: "no_tools",
    });
    expect(skipReason({ tools: false }, req(), 1, undefined)).toBeUndefined();
  });

  it("skips a member whose context is smaller than the tokens", () => {
    expect(skipReason({ context: 10 }, req(), 11, undefined)).toEqual({
      reason: "context",
    });
    expect(skipReason({ context: 10 }, req(), 10, undefined)).toBeUndefined();
  });

  it("skips an unavailable member with its reason and until", () => {
    expect(skipReason({}, req(), 1, cooling)).toEqual({
      reason: "cooling",
      until: 500,
    });
  });

  it("prefers no_tools, then context, then unavailable", () => {
    const small = { context: 1 };
    expect(
      skipReason({ ...small, tools: false }, req({ tools }), 9, cooling),
    ).toEqual({ reason: "no_tools" });
    expect(skipReason(small, req(), 9, cooling)).toEqual({ reason: "context" });
  });

  it("skips nothing for an able and available member", () => {
    expect(
      skipReason({ tools: true, context: 100 }, req({ tools }), 9, undefined),
    ).toBeUndefined();
  });
});

describe("chainQueue", () => {
  it("returns the ready members in order", () => {
    expect(
      chainQueue([
        { member: "a", skip: undefined },
        { member: "b", skip: { reason: "cooling", until: 1 } },
        { member: "c", skip: undefined },
      ]),
    ).toEqual(["a", "c"]);
  });

  it("with none ready, returns those with an until, soonest first", () => {
    expect(
      chainQueue([
        { member: "a", skip: { reason: "cooling", until: 50 } },
        { member: "b", skip: { reason: "context" } },
        { member: "c", skip: { reason: "limit", until: 10 } },
      ]),
    ).toEqual(["c", "a"]);
  });
});

describe("routing rules", () => {
  const ctx: RouteContext = {
    agent: "coder",
    tags: ["eng"],
    from: "human",
    body: "Fix this BUG",
  };

  it("ruleMatches needs every given condition", () => {
    expect(ruleMatches({}, undefined, 10)).toBe(true);
    expect(
      ruleMatches(
        { agent: ["coder"], tags: ["ops", "eng"], from: ["human"] },
        ctx,
        10,
      ),
    ).toBe(true);
    expect(ruleMatches({ match: "\\bbug\\b" }, ctx, 10)).toBe(true);
    expect(ruleMatches({ agent: ["coder"], from: ["planner"] }, ctx, 10)).toBe(
      false,
    );
    expect(ruleMatches({ match: "bug" }, undefined, 10)).toBe(false);
    expect(ruleMatches({ minTokens: 11 }, ctx, 10)).toBe(false);
    expect(ruleMatches({ maxTokens: 9 }, ctx, 10)).toBe(false);
    expect(ruleMatches({ minTokens: 10, maxTokens: 10 }, ctx, 10)).toBe(true);
  });

  it("pickRoute takes the first matching rule, else the default", () => {
    const router = {
      rules: [
        { name: "long", when: { minTokens: 1000 }, use: "big" },
        { name: "code", when: { match: "bug" }, use: "coder" },
      ],
      default: "cheap",
    };
    expect(pickRoute(router, req({ context: ctx }))).toEqual({
      rule: "code",
      target: "coder",
    });
    expect(pickRoute(router, req())).toEqual({
      rule: "default",
      target: "cheap",
    });
  });
});

describe("nameKind", () => {
  const config = parseModelsConfig(
    {
      models: {
        a: { provider: "ollama", model: "a" },
        b: { provider: "ollama", model: "b" },
      },
      chains: { free: { models: ["a"] } },
      routers: { r: { rules: [], default: "free" } },
    },
    "test",
  );

  it("tells a model, a chain and a router apart", () => {
    expect(nameKind(config, "a")).toBe("model");
    expect(nameKind(config, "free")).toBe("chain");
    expect(nameKind(config, "r")).toBe("router");
  });

  it('reads "a > b" of known models as inline', () => {
    expect(nameKind(config, "a > b")).toBe("inline");
  });

  it("is undefined for an unknown name or an inline chain with an unknown part", () => {
    expect(nameKind(config, "nope")).toBeUndefined();
    expect(nameKind(config, "a > nope")).toBeUndefined();
    expect(nameKind(config, "a > free")).toBeUndefined();
  });
});
