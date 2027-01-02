import { describe, expect, it } from "vitest";
import {
  buildSteps,
  type PlainSteps,
} from "../../../src/adapters/out/swipl/trace-steps.ts";

const ALLOW = { decision: "allow", rule: "r" } as const;
const plain: PlainSteps = { after: [ALLOW, ALLOW, ALLOW], final: ALLOW };

type Row = [decision: string, strength: string, name: string, kind: string];

/** The agent's step of a level with these candidates; candidate `i` is the clause at line `i + 1`. */
function agentStep(candidates: Row[], chosen: Row) {
  const found = candidates.map((_, i) => [
    "cand",
    "",
    "",
    "",
    "",
    "",
    "rule",
    "/rules/core.pl",
    i + 1,
    i,
  ]);
  const level = [
    "level",
    2,
    "agent:a",
    "allow",
    "r",
    chosen[0],
    chosen[2],
    "allow",
    "allow",
    "false",
    "false",
    "true",
    candidates,
    candidates,
    [chosen],
  ];
  const steps = buildSteps(
    [...found, ["cands"], level],
    plain,
    new Map(),
    undefined,
  );
  return steps[2];
}

describe("buildSteps: candidates of one name", () => {
  it("shows the chosen one by its decision", () => {
    const allow: Row = ["allow", "default", "r", "rule"];
    const deny: Row = ["deny", "default", "r", "rule"];
    const step = agentStep([allow, deny], deny);
    expect(step?.level?.chosen).toMatchObject({
      decision: "deny",
      clause: { line: 2 },
    });
    expect(step?.clause?.line).toBe(2);
  });

  it("shows the chosen one by its strength", () => {
    const soft: Row = ["deny", "default", "r", "rule"];
    const firm: Row = ["deny", "firm", "r", "rule"];
    const step = agentStep([soft, firm], firm);
    expect(step?.level?.chosen).toMatchObject({
      strength: "firm",
      clause: { line: 2 },
    });
    expect(step?.clause?.line).toBe(2);
  });

  it("keeps each entered one's own strength and clause", () => {
    const soft: Row = ["deny", "default", "r", "rule"];
    const firm: Row = ["deny", "firm", "r", "rule"];
    const step = agentStep([soft, firm], firm);
    expect(
      step?.level?.entered.map((c) => [c.strength, c.clause?.line]),
    ).toEqual([
      ["default", 1],
      ["firm", 2],
    ]);
  });
});
