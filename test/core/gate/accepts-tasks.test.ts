// `accepts_tasks_from` is decided twice: by the Prolog rules when a task is
// created, and by AgentEntry when agents are listed. They answer alike except
// for the human and an eval run, both allowed by the gate whatever the list says.
// No team address row: neither side expands one, and a Caller is never a team.
import { describe, expect, it } from "vitest";
import { PrologActionPolicy } from "../../../src/adapters/out/swipl/prolog-action.policy.ts";
import { PrologRules } from "../../../src/adapters/out/swipl/rules.ts";
import { AgentEntry } from "../../../src/core/agent/domain/model/agent-entry.ts";
import type { Caller } from "../../../src/core/domain/caller.ts";
import { engine, RULES_DIR } from "../../prolog.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";

const listed = anAgentSpec({
  id: "listed",
  acceptsTasksFrom: ["planner", "external:desktop"],
});
const open = anAgentSpec({ id: "open", acceptsTasksFrom: ["*"] });
const closed = anAgentSpec({ id: "closed", acceptsTasksFrom: [] });
const callers = [
  anAgentSpec({ id: "planner" }),
  anAgentSpec({ id: "reviewer" }),
];

const gate = new PrologActionPolicy({
  rules: new PrologRules(engine, RULES_DIR),
  agents: () => [listed, open, closed, ...callers],
});

const yes = { decision: "allow", rule: "accepts_tasks/2" };
const no = { decision: "deny", rule: "accepts_tasks/2" };
const human = { decision: "allow", rule: "human_any/0" };

// [target, caller, what the gate answers, whether the listing says it accepts]
const table = [
  // Expected difference: the gate allows the human any action, whatever the
  // list says, while the listing goes by the names on the list.
  [listed, "human", human, false],
  [listed, "planner", yes, true],
  [listed, "reviewer", no, false],
  [listed, "external:desktop", yes, true],
  [listed, "external:other", no, false],
  // Expected difference: the gate lets an eval run hand any agent a task, while
  // the listing goes by the list alone, since an eval run never lists agents.
  [listed, "evals:x", yes, false],
  [open, "human", human, true],
  [open, "planner", yes, true],
  [open, "reviewer", yes, true],
  [open, "external:desktop", yes, true],
  [open, "external:other", yes, true],
  [open, "evals:x", yes, true],
  // As above: nobody is on the list.
  [closed, "human", human, false],
  [closed, "planner", no, false],
  [closed, "reviewer", no, false],
  [closed, "external:desktop", no, false],
  [closed, "external:other", no, false],
  // Expected difference, as for `listed`.
  [closed, "evals:x", yes, false],
] as const;

describe("accepts_tasks_from in the gate and the listing", () => {
  it.each(
    table.map(([target, caller, answer, listing]) => ({
      to: target.id,
      caller,
      target,
      answer,
      listing,
    })),
  )("$to from $caller", async ({ target, caller, answer, listing }) => {
    const spec = callers.find((c) => c.id === caller);
    const decided = await gate.decide({
      agent: caller,
      ...(spec && { spec }),
      action: { kind: "create_task", agent: target.id, input: "do it" },
    });

    expect({
      gate: decided,
      listing: AgentEntry.of(target, caller as Caller).acceptsTasks,
    }).toEqual({ gate: answer, listing });
  });
});
