// `conclude_run` and `propose_change` write all of what they record, or none.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConcludeEvalRunCommand } from "../../../src/features/evals/commands/conclude-eval-run/conclude-eval-run.command.ts";
import { ProposeChangesCommand } from "../../../src/features/evals/commands/propose-changes/propose-changes.command.ts";
import { atomicSetup } from "./atomic-setup.ts";

const NOW = "2026-12-19T10:00:00.000Z";

let s: ReturnType<typeof atomicSetup>;
beforeEach(() => {
  s = atomicSetup();
});
afterEach(() => s.close());

describe("concludeRun, one unit of work", () => {
  it("leaves the run without conclusions when the proposal's outcome fails", () => {
    s.store.evalRuns.create({
      id: "e_2",
      target: "builder",
      suite: "regression",
      kind: "regression",
      gitSha: null,
      dirty: false,
      trials: 1,
      status: "completed",
      costUsd: 0,
      createdBy: "eval-lead",
      startedAt: NOW,
      endedAt: null,
      pid: null,
      host: null,
    });
    s.store.evalProposals.add({
      id: "p_1",
      target: "builder",
      findings: ["f_1"],
      change: "x",
      evidence: ["e_1"],
      status: "approved",
      taskId: "t_9",
      beforeRun: "e_1",
      afterRun: null,
      outcome: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    const unset = s.store.evalRuns.get("e_2")?.conclusions;
    vi.spyOn(s.store.evalProposals, "setOutcome").mockImplementation(() => {
      throw new Error("boom");
    });
    const { findings } = s.build();

    expect(() =>
      findings.concludeRun.execute(
        new ConcludeEvalRunCommand("e_2", "no change", {
          id: "p_1",
          outcome: "refuted",
        }),
      ),
    ).toThrow("boom");

    expect(s.store.evalRuns.get("e_2")?.conclusions).toBe(unset);
  });
});

describe("proposeChanges, one unit of work", () => {
  it("records no proposal when the second one fails", () => {
    const add = s.store.evalProposals.add.bind(s.store.evalProposals);
    let calls = 0;
    vi.spyOn(s.store.evalProposals, "add").mockImplementation((p) => {
      if (++calls === 2) throw new Error("boom");
      add(p);
    });
    const { findings } = s.build();
    const proposal = (target: string) => ({
      target,
      change: "ask first",
      findings: ["f_1"],
      evidenceRuns: ["e_1"],
      lead: "ops",
    });

    expect(() =>
      findings.proposeChanges.execute(
        new ProposeChangesCommand(
          { proposals: [proposal("builder"), proposal("reviewer")], hash: "h" },
          { requestedBy: "eval-lead" },
          true,
          [],
          {},
        ),
      ),
    ).toThrow("boom");

    expect(s.rows("eval_proposals")).toBe(0);
  });
});
