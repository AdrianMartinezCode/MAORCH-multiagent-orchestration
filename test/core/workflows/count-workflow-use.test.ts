import { expect, it } from "vitest";
import { CountWorkflowUseQuery } from "../../../src/features/workflows/queries/count-workflow-use/count-workflow-use.query.ts";
import { CountWorkflowUseUseCase } from "../../../src/features/workflows/queries/count-workflow-use/count-workflow-use.use-case.ts";
import { InMemoryRunRepository } from "../fakes/in-memory-run.repository.ts";
import { InMemoryShapeRepository } from "../fakes/in-memory-shape.repository.ts";
import { ephemeral, persistent } from "./support/shapes.ts";
import { graphRevision, storedRun } from "./support/stored-runs.ts";

it("counts the runs of each agent by how it came by them, and the shapes it kept", () => {
  const runs = new InMemoryRunRepository();
  const shapes = new InMemoryShapeRepository();
  const open = (id: string, extra: Parameters<typeof storedRun>[0]) =>
    runs.open(storedRun({ id, ...extra }), graphRevision(id));
  open("r1", { ownerAgent: "lead", made: "used" });
  open("r2", { ownerAgent: "lead", made: "drawn" });
  open("r3", { ownerAgent: "ops", made: "adapted" });
  open("r4", {
    ownerAgent: "lead",
    made: "used",
    parent: { runId: "r2", node: "a", execution: 1, try: 1 },
  });
  const byAgent = { kind: "agent", id: "planner" } as const;
  shapes.add(persistent({ id: "p1", origin: byAgent }));
  shapes.add(
    persistent({ id: "p2", name: "b", origin: { kind: "human", id: "x" } }),
  );
  shapes.add(ephemeral({ id: "e1" }));

  const use = new CountWorkflowUseUseCase(runs, shapes);
  expect(use.execute(new CountWorkflowUseQuery())).toEqual([
    { agent: "lead", used: 1, adapted: 0, drawn: 1, kept: 0 },
    { agent: "ops", used: 0, adapted: 1, drawn: 0, kept: 0 },
    { agent: "planner", used: 0, adapted: 0, drawn: 0, kept: 1 },
  ]);
});
