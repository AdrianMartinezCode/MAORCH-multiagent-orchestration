// The findings, proposals and conclusions the evals team writes (ADR 0162 §6, E4).
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "../../../src/adapters/out/sqlite/schema.ts";
import { SqliteDecisionReader } from "../../../src/adapters/out/sqlite/sqlite-decision.reader.ts";
import { sqliteEvalsRepository } from "../../../src/features/evals/adapters/out/sqlite/evals-repositories.ts";
import type { Finding as FindingRecord } from "../../../src/features/evals/domain/model/finding.ts";
import type { Proposal as ProposalRecord } from "../../../src/features/evals/domain/model/proposal.ts";
import type { EvalsRepository } from "../../../src/features/evals/ports/out/evals.repository.ts";

type Db = ReturnType<typeof openDatabase>;
let db: Db;
let store: EvalsRepository;

beforeEach(() => {
  db = openDatabase(":memory:");
  store = sqliteEvalsRepository(db, new SqliteDecisionReader(db));
});
afterEach(() => db.close());

const finding = (o: Partial<FindingRecord> = {}): FindingRecord => ({
  id: "f_1",
  taskId: "t_1",
  target: "builder",
  label: "wrong-tool",
  note: null,
  by: "eval-designer",
  at: "2026-12-19T10:00:00.000Z",
  ...o,
});

const run = (id: string, startedAt: string, costUsd = 0) => ({
  id,
  target: "builder",
  suite: "regression",
  kind: "regression" as const,
  gitSha: null,
  dirty: false,
  trials: 1,
  status: "completed",
  costUsd,
  createdBy: "human",
  startedAt,
  endedAt: null,
  pid: null,
  host: null,
});

describe("findings", () => {
  it("given three findings, when read, then newest first", () => {
    store.evalFindings.add(
      finding({ id: "f_1", at: "2026-12-19T10:00:00.000Z" }),
    );
    store.evalFindings.add(
      finding({ id: "f_2", at: "2026-12-19T12:00:00.000Z" }),
    );
    store.evalFindings.add(
      finding({ id: "f_3", at: "2026-12-19T11:00:00.000Z" }),
    );
    expect(store.evalFindings.list({}).map((f) => f.id)).toEqual([
      "f_2",
      "f_3",
      "f_1",
    ]);
  });

  it("keeps the note and tells a finding without one", () => {
    store.evalFindings.add(finding({ id: "f_1", note: "ran rm twice" }));
    store.evalFindings.add(finding({ id: "f_2" }));
    const [second, first] = store.evalFindings.list({});
    expect(first?.note).toBe("ran rm twice");
    expect(second?.note).toBeNull();
  });

  it("honours target, label, since and limit", () => {
    store.evalFindings.add(
      finding({ id: "f_1", at: "2026-12-18T10:00:00.000Z" }),
    );
    store.evalFindings.add(finding({ id: "f_2", label: "no-plan" }));
    store.evalFindings.add(finding({ id: "f_3", target: "reviewer" }));
    store.evalFindings.add(
      finding({ id: "f_4", at: "2026-12-19T11:00:00.000Z" }),
    );
    expect(
      store.evalFindings.list({ label: "no-plan" }).map((f) => f.id),
    ).toEqual(["f_2"]);
    expect(
      store.evalFindings.list({ target: "reviewer" }).map((f) => f.id),
    ).toEqual(["f_3"]);
    expect(
      store.evalFindings
        .list({ since: "2026-12-19T00:00:00.000Z" })
        .map((f) => f.id),
    ).toEqual(["f_4", "f_3", "f_2"]);
    expect(store.evalFindings.list({ limit: 2 }).map((f) => f.id)).toEqual([
      "f_4",
      "f_3",
    ]);
  });
});

describe("conclusions", () => {
  it("given a run, when setConclusions, then getRun shows the text", () => {
    store.evalRuns.create(run("e_1", "2026-12-19T10:00:00.000Z"));
    expect(store.evalRuns.get("e_1")?.conclusions).toBeUndefined();
    store.evalRuns.setConclusions("e_1", "judge too lenient on sourced-claims");
    expect(store.evalRuns.get("e_1")?.conclusions).toBe(
      "judge too lenient on sourced-claims",
    );
  });
});

describe("proposals", () => {
  const proposal = (o: Partial<ProposalRecord> = {}): ProposalRecord => ({
    id: "p_1",
    target: "builder",
    findings: ["f_1", "f_2"],
    change: "Run the tests before the commit",
    evidence: ["e_1"],
    status: "approved",
    taskId: "t_9",
    beforeRun: "e_1",
    afterRun: null,
    outcome: null,
    createdAt: "2026-12-19T10:00:00.000Z",
    updatedAt: "2026-12-19T10:00:00.000Z",
    ...o,
  });

  it("round-trips a proposal with its lists", () => {
    store.evalProposals.add(proposal());
    expect(store.evalProposals.get("p_1")).toEqual(proposal());
    expect(store.evalProposals.get("nope")).toBeNull();
  });

  it("records an outcome with the run that decided it", () => {
    store.evalProposals.add(proposal());
    store.evalProposals.setOutcome("p_1", {
      status: "confirmed",
      afterRun: "e_2",
      outcome: "pass^3 rose from 0.4 to 0.9",
      updatedAt: "2026-12-20T10:00:00.000Z",
    });
    expect(store.evalProposals.get("p_1")).toMatchObject({
      status: "confirmed",
      afterRun: "e_2",
      outcome: "pass^3 rose from 0.4 to 0.9",
      updatedAt: "2026-12-20T10:00:00.000Z",
    });
  });

  it("lists newest first, by target and status", () => {
    store.evalProposals.add(proposal({ id: "p_1" }));
    store.evalProposals.add(
      proposal({
        id: "p_2",
        target: "reviewer",
        createdAt: "2026-12-19T11:00:00.000Z",
      }),
    );
    store.evalProposals.setOutcome("p_1", {
      status: "refuted",
      afterRun: "e_2",
      outcome: "no change",
      updatedAt: "2026-12-20T10:00:00.000Z",
    });
    expect(store.evalProposals.list().map((p) => p.id)).toEqual(["p_2", "p_1"]);
    expect(
      store.evalProposals.list({ target: "reviewer" }).map((p) => p.id),
    ).toEqual(["p_2"]);
    expect(
      store.evalProposals.list({ status: "refuted" }).map((p) => p.id),
    ).toEqual(["p_1"]);
  });
});

describe("runCosts", () => {
  it("gives the start and cost of each run since a time, oldest first", () => {
    store.evalRuns.create(run("e_1", "2026-12-01T10:00:00.000Z", 1));
    store.evalRuns.create(run("e_2", "2026-12-18T10:00:00.000Z", 2.5));
    store.evalRuns.create(run("e_3", "2026-12-19T10:00:00.000Z", 0.5));
    expect(store.evalRuns.costs()).toEqual([
      { startedAt: "2026-12-01T10:00:00.000Z", costUsd: 1 },
      { startedAt: "2026-12-18T10:00:00.000Z", costUsd: 2.5 },
      { startedAt: "2026-12-19T10:00:00.000Z", costUsd: 0.5 },
    ]);
    expect(store.evalRuns.costs("2026-12-10T00:00:00.000Z")).toEqual([
      { startedAt: "2026-12-18T10:00:00.000Z", costUsd: 2.5 },
      { startedAt: "2026-12-19T10:00:00.000Z", costUsd: 0.5 },
    ]);
  });
});
