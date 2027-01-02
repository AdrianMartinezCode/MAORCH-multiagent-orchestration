// Decision 9 of the cutover: a checker that is a step of a run says its verdict
// with the step's outcome, and any other with its `Verdict:` line.
import { describe, expect, it } from "vitest";
import { openDatabase } from "../../../src/adapters/out/sqlite/schema.ts";
import { SqliteScorecardReader } from "../../../src/features/evals/adapters/out/sqlite/sqlite-scorecard.reader.ts";
import { bucket } from "../../../src/features/evals/domain/model/scorecard-week.ts";
import { runRows } from "../../support/run-rows.ts";

/** A builder's task checked by a verifier's, which answered `result`. */
function world(result: string, input = "Check it") {
  const db = openDatabase(":memory:");
  const add = db.prepare(
    `INSERT INTO tasks (id, agent, requested_by, parent_task_id, thread, input,
       result, state, cost_usd, created_at, updated_at)
     VALUES (?, ?, 'lead', ?, ?, ?, ?, 'completed', 0, ?, ?)`,
  );
  const task = (
    id: string,
    agent: string,
    parent: string | null,
    text: string,
    answer: string | null,
    at: number,
  ) => {
    const time = `2026-12-19T08:00:0${at}.000Z`;
    add.run(id, agent, parent, `task:${id}`, text, answer, time, time);
  };
  task("lead", "lead", null, "Do it", null, 0);
  task("built", "builder", "lead", "Build it", "done", 1);
  task("check", "verifier", "lead", input, result, 2);
  const verified = () => {
    const facts = new SqliteScorecardReader(db).facts({
      kind: "agent",
      id: "builder",
    });
    return bucket("w", facts, ["verified"]).verified;
  };
  return { rows: runRows(db), verified };
}

/** The check as a step with this outcome. */
function step(result: string, outcome: string | undefined, shape = "x") {
  const { rows, verified } = world(result, `Workflow: ${shape}\n\nCheck it`);
  rows.run("r1", "dev-change", "lead");
  rows.step("r1", "verify", "check", outcome ? { outcome } : {});
  return verified();
}

describe("the verdict of a check", () => {
  it("reads the line of a task that is in no run, whatever its header", () => {
    expect(world("Verdict: pass").verified()).toMatchObject({ n: 1, pass: 1 });
    expect(
      world("Verdict: fail", "Workflow: dev-change\n\nx").verified(),
    ).toMatchObject({ n: 1, pass: 0 });
  });

  it("reads the line of a check that owns a run", () => {
    const { rows, verified } = world("Verdict: pass");
    rows.run("r1", "spec-review", "check");
    expect(verified()).toMatchObject({ n: 1, pass: 1 });
  });

  it("takes the outcome of a step over what its result says", () => {
    expect(step("Verdict: fail", "pass")).toMatchObject({ n: 1, pass: 1 });
    expect(step("Verdict: pass", "fail")).toMatchObject({ n: 1, pass: 0 });
  });

  it("counts a review that ended with findings as a fail", () => {
    expect(step("Verdict: pass", "findings")).toMatchObject({ n: 1, pass: 0 });
  });

  it("counts any other outcome of a step, or none, as unknown", () => {
    expect(step("Verdict: pass", "done")).toMatchObject({ n: 0 });
    expect(step("Verdict: pass", undefined)).toMatchObject({ n: 0 });
  });
});
