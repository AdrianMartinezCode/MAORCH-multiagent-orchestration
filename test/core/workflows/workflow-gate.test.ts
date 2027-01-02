// What the rules say of the tool `workflow`.
import { describe, expect, it } from "vitest";
import { resolveApproval } from "../../support/seed-approval.ts";
import { content } from "./support/shape-use-cases.ts";
import { turns } from "./support/workflow-turns.ts";

const define = (extra: Record<string, unknown> = {}) => ({
  action: "define",
  graph: content(),
  ...extra,
});

describe("the gate on workflow", () => {
  it("allows list, get, check, an ephemeral define and one in the own project", async () => {
    const world = turns();
    const turn = world.turn({ task: world.task() });
    await turn.call(define());
    const id = world.store.shapes.list()[0]?.id;
    await turn.call({ action: "list" });
    await turn.call({ action: "get", shape: id });
    await turn.call({ action: "check", graph: content() });
    await turn.call(define({ persistent: true }));
    expect(turn.effects.audit.map((a) => JSON.stringify(a))).toHaveLength(5);
    expect(JSON.stringify(turn.effects.audit)).not.toMatch(/"(deny|ask)"/);
    expect(world.store.shapes.list()).toHaveLength(2);
  });

  it.each(["global", "plugin:acme"])(
    "asks before a define in scope %s, by workflow_wide_scope/2",
    async (scope) => {
      const world = turns();
      const turn = world.turn({ task: world.task() });
      await turn.call(define({ persistent: true, scope }));
      expect(world.store.shapes.list()).toEqual([]);
      const pending = world.store.approvals.pending();
      expect(pending).toHaveLength(1);
      expect(JSON.stringify([turn.effects.audit, pending])).toContain(
        "workflow_wide_scope/2",
      );
    },
  );

  it("shows an approval title, scope, name and the graph in lines", async () => {
    const world = turns();
    await world
      .turn({ task: world.task() })
      .call(define({ persistent: true, scope: "global" }));
    const shown = JSON.stringify(world.store.approvals.pending()[0] ?? null);
    for (const word of [
      "Review loop",
      "global",
      "review-loop",
      "starting at a",
    ]) {
      expect(shown).toContain(word);
    }
    expect(shown).not.toContain("when_to_use");
    expect(shown).not.toContain("nodes");
  });

  it("shows every text in full in the approval, and not in the audit row", async () => {
    const world = turns();
    const turn = world.turn({ task: world.task() });
    const [step, end] = content().nodes;
    const graph = content({
      nodes: [
        {
          ...step,
          instructions: "First line\nsecond instruction line",
          acceptance: "Accept one\naccept two",
          documents: ["rules"],
        },
        end,
      ],
      documents: [{ name: "rules", text: "Rule one\nrule two" }],
    });

    await turn.call(define({ graph, persistent: true, scope: "global" }));

    const pending = world.store.approvals.pending()[0];
    expect(pending?.args.texts).toEqual([
      "step a, instructions:",
      "  First line",
      "  second instruction line",
      "step a, acceptance:",
      "  Accept one",
      "  accept two",
      "step a attaches: rules",
      "document rules:",
      "  Rule one",
      "  rule two",
    ]);
    expect(JSON.stringify(turn.effects.audit)).not.toContain(
      "second instruction line",
    );
  });

  it("makes a granted define once, and asks again for a changed graph", async () => {
    const world = turns();
    const turn = world.turn({ task: world.task() });
    const call = define({ persistent: true, scope: "global" });
    await turn.call(call);
    const [asked] = world.store.approvals.pending();
    expect(asked).toBeDefined();
    resolveApproval(world.store.approvals, asked?.id as string, true);

    await turn.call({ ...call, graph: content({ title: "Changed" }) });
    expect(world.store.shapes.list()).toEqual([]);
    expect(world.store.approvals.pending()).toHaveLength(1);

    await turn.call(call);
    expect(world.store.shapes.list()).toMatchObject([{ scope: "global" }]);
  });

  it("denies an agent that uses no_workflows", async () => {
    const world = turns();
    const turn = world.turn({
      agent: "blocked",
      task: world.task("alpha", "blocked"),
    });
    await turn.call(define());
    expect(JSON.stringify(turn.effects.audit)).toContain("no_workflows");
    expect(world.store.shapes.list()).toEqual([]);
  });
});
