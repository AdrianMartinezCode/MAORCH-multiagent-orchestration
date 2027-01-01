import { expect, it } from "vitest";
import type {
  ChainState,
  Interceptor,
  Stage,
} from "../../src/core/engine/tool-call/interceptor.ts";
import {
  orderSteps,
  runChain,
} from "../../src/core/engine/tool-call/tool-call-chain.ts";

it("runs steps in stage order, core before feature, then registration order", async () => {
  const ran: string[] = [];
  const step = (stage: Stage, id: string, core = false): Interceptor => ({
    stage,
    id,
    ...(core && { core }),
    async run(_state, next) {
      ran.push(id);
      await next();
    },
  });
  const steps = [
    step("metrics", "f-metrics"),
    step("audit", "c-audit", true),
    step("gate", "f-gate"),
    step("gate", "c-gate", true),
    step("resolve", "c-resolve", true),
    step("gate", "f-gate-2"),
    step("execute", "c-execute", true),
    step("guards", "f-guards"),
  ];
  const order = [
    "c-resolve",
    "f-guards",
    "c-gate",
    "f-gate",
    "f-gate-2",
    "c-audit",
    "c-execute",
    "f-metrics",
  ];
  expect(orderSteps(steps).map((s) => s.id)).toEqual(order);
  await runChain(steps, {} as ChainState);
  expect(ran).toEqual(order);
});
