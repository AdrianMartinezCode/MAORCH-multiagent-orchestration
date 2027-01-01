import { describe, expect, it } from "vitest";
import { FakeModel } from "../src/adapters/out/fake/fake-model.ts";
import { Health } from "../src/adapters/out/models/catalog-model-gateway.factory.ts";
import { ChainModelGateway } from "../src/adapters/out/models/chain-model.gateway.ts";
import { RouterModelGateway } from "../src/adapters/out/models/router-model.gateway.ts";
import { ChainError } from "../src/core/model/domain/errors/chain.error.ts";
import type {
  ModelEvent,
  ModelRequest,
  RouteContext,
} from "../src/core/model/domain/model/model-call.ts";
import { estimateTokens } from "../src/core/model/domain/model/model-chain.ts";
import {
  pickRoute,
  ruleMatches,
} from "../src/core/model/domain/model/model-route.ts";
import type { ModelGateway } from "../src/core/model/ports/out/model.gateway.ts";
import { systemClock, testClock } from "./clock.ts";

const httpError = (status: number, message = `HTTP ${status}`) =>
  Object.assign(new Error(message), { status, headers: {} });

/** Answers with its own name, or throws `error` on every call. */
function model(id: string, error?: Error): FakeModel {
  return new FakeModel(() => {
    if (error) throw error;
    return [
      FakeModel.text(`from ${id}`),
      { type: "done", served: { name: id, provider: "p", model: id } },
    ];
  }, id);
}

const req = (over: Partial<ModelRequest> = {}): ModelRequest => ({
  model: "x",
  messages: [{ role: "user", content: "hi" }],
  tools: [],
  ...over,
});

async function run(m: ModelGateway, r = req()): Promise<ModelEvent[]> {
  const out: ModelEvent[] = [];
  for await (const e of m.complete(r)) out.push(e);
  return out;
}

const done = (events: ModelEvent[]) =>
  events.find((e) => e.type === "done") as Extract<
    ModelEvent,
    { type: "done" }
  >;

describe("ChainModelGateway", () => {
  it("answers from the first model that works and records every attempt", async () => {
    const health = new Health(Date.now);
    const chain = new ChainModelGateway(
      "free",
      [{ adapter: model("a", httpError(429)) }, { adapter: model("b") }],
      health,
      systemClock,
    );
    const events = await run(chain);
    expect(events[0]).toEqual({ type: "text", text: "from b" });
    const d = done(events);
    expect(d.served?.name).toBe("b");
    expect(
      d.attempts?.map((a) => [a.model, a.outcome, a.reason, a.status]),
    ).toEqual([
      ["a", "failed", "rate_limited", 429],
      ["b", "ok", undefined, undefined],
    ]);
    expect(health.unavailable("a")?.reason).toBe("cooling");
  });

  it("skips a cooling model on the next call", async () => {
    const health = new Health(Date.now);
    const a = model("a", httpError(503));
    const chain = new ChainModelGateway(
      "c",
      [{ adapter: a }, { adapter: model("b") }],
      health,
      systemClock,
    );
    await run(chain);
    const d = done(await run(chain));
    expect(a.requests).toHaveLength(1);
    expect(d.attempts?.[0]).toEqual({
      model: "a",
      outcome: "skipped",
      reason: "cooling",
    });
  });

  it("skips models without tools or with too small a window", async () => {
    const chain = new ChainModelGateway(
      "c",
      [
        { adapter: model("notools"), tools: false },
        { adapter: model("small"), context: 1 },
        { adapter: model("big") },
      ],
      new Health(Date.now),
      systemClock,
    );
    const tools = [{ name: "t", description: "d", parameters: {} }];
    const d = done(await run(chain, req({ tools })));
    expect(
      d.attempts?.map((a) => `${a.model}:${a.reason ?? a.outcome}`),
    ).toEqual(["notools:no_tools", "small:context", "big:ok"]);
  });

  it("fails open: with every model cooling, tries the soonest available", async () => {
    let t = 0;
    const clock = testClock(() => t);
    const health = new Health(clock.now);
    health.failed("a", {
      cls: "rate_limited",
      action: "next",
      cooldown: 50_000,
      message: "",
    });
    health.failed("b", {
      cls: "rate_limited",
      action: "next",
      cooldown: 10_000,
      message: "",
    });
    const chain = new ChainModelGateway(
      "c",
      [{ adapter: model("a") }, { adapter: model("b") }],
      health,
      clock,
    );
    t = 1;
    const d = done(await run(chain));
    expect(d.served?.name).toBe("b");
    expect(d.attempts?.map((a) => `${a.model}:${a.outcome}`)).toEqual([
      "a:skipped",
      "b:skipped",
      "b:ok",
    ]);
  });

  it("stops on a bad request without trying the rest", async () => {
    const b = model("b");
    const chain = new ChainModelGateway(
      "c",
      [{ adapter: model("a", httpError(400, "invalid role")) }, { adapter: b }],
      new Health(Date.now),
      systemClock,
    );
    await expect(run(chain)).rejects.toThrow(ChainError);
    expect(b.requests).toHaveLength(0);
  });

  it("throws one error naming every attempt when all fail", async () => {
    const chain = new ChainModelGateway(
      "c",
      [
        { adapter: model("a", httpError(429)) },
        { adapter: model("b", httpError(502)) },
      ],
      new Health(Date.now),
      systemClock,
    );
    await expect(run(chain)).rejects.toThrow(
      "chain c: no model answered [a: failed (rate_limited); b: failed (upstream)]",
    );
  });

  it("rethrows an abort as is and does not cool the model down", async () => {
    const abort = Object.assign(new Error("aborted"), { name: "AbortError" });
    const health = new Health(Date.now);
    const chain = new ChainModelGateway(
      "c",
      [{ adapter: model("a", abort) }],
      health,
      systemClock,
    );
    await expect(run(chain)).rejects.toBe(abort);
    expect(health.unavailable("a")).toBeUndefined();
  });

  it("round-robin starts one further on each call", async () => {
    const chain = new ChainModelGateway(
      "c",
      [
        { adapter: model("a") },
        { adapter: model("b") },
        { adapter: model("c") },
      ],
      new Health(Date.now),
      systemClock,
      "round-robin",
    );
    const served = [];
    for (let i = 0; i < 4; i++)
      served.push(done(await run(chain)).served?.name);
    expect(served).toEqual(["a", "b", "c", "a"]);
  });

  it("estimates tokens as characters / 4", () => {
    expect(
      estimateTokens(
        req({ messages: [{ role: "user", content: "x".repeat(400) }] }),
      ),
    ).toBe(
      101, // 400 characters plus "[]" for no tools, rounded up
    );
  });
});

describe("routers", () => {
  const ctx: RouteContext = {
    agent: "coder",
    tags: ["eng"],
    from: "human",
    body: "Fix this BUG",
  };

  it("matches every given condition", () => {
    expect(ruleMatches({}, ctx, 10)).toBe(true);
    expect(ruleMatches({ agent: ["coder"] }, ctx, 10)).toBe(true);
    expect(ruleMatches({ agent: ["writer"] }, ctx, 10)).toBe(false);
    expect(ruleMatches({ tags: ["ops", "eng"] }, ctx, 10)).toBe(true);
    expect(ruleMatches({ from: ["planner"] }, ctx, 10)).toBe(false);
    expect(ruleMatches({ match: "\\bbug\\b" }, ctx, 10)).toBe(true);
    expect(ruleMatches({ minTokens: 100 }, ctx, 10)).toBe(false);
    expect(ruleMatches({ maxTokens: 5 }, ctx, 10)).toBe(false);
    expect(
      ruleMatches({ match: "bug", from: ["human"], minTokens: 5 }, ctx, 10),
    ).toBe(true);
    expect(ruleMatches({ match: "bug" }, undefined, 10)).toBe(false);
  });

  it("picks the first matching rule, else the default", () => {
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
    expect(
      pickRoute(router, req({ context: { ...ctx, body: "hello" } })),
    ).toEqual({
      rule: "default",
      target: "cheap",
    });
  });

  it("reports its choice and answers from the target", async () => {
    const targets: Record<string, ModelGateway> = {
      coder: model("coder"),
      cheap: model("cheap"),
    };
    const router = new RouterModelGateway(
      "r",
      {
        rules: [{ name: "code", when: { match: "bug" }, use: "coder" }],
        default: "cheap",
      },
      (t) => targets[t] as ModelGateway,
    );
    const events = await run(router, req({ context: ctx }));
    expect(events[0]).toEqual({
      type: "route",
      router: "r",
      rule: "code",
      target: "coder",
    });
    expect(done(events).served?.name).toBe("coder");
  });
});
