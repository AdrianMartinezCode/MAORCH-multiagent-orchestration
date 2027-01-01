import { describe, expect, it } from "vitest";
import { ChangeTraceSettingsCommand } from "../../../src/core/gate/commands/change-trace-settings/change-trace-settings.command.ts";
import { InvalidTraceSettingsError } from "../../../src/core/gate/domain/errors/invalid-trace-settings.error.ts";
import { FindDecisionQuery } from "../../../src/core/gate/queries/find-decision/find-decision.query.ts";
import { ListRulesQuery } from "../../../src/core/gate/queries/list-rules/list-rules.query.ts";
import { gateQueriesModule } from "../../../src/main/gate.module.ts";
import { aDecision } from "../fakes/a-decision.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { FakeDecisionReader } from "../fakes/fake-decision.reader.ts";
import { FakeExplainedActionPolicy } from "../fakes/fake-explained-action.policy.ts";
import { FakeGateTraceRepository } from "../fakes/fake-gate-trace.repository.ts";
import { FakeRuleReader } from "../fakes/fake-rule.reader.ts";
import { FakeTraceSettingsRepository } from "../fakes/fake-trace-settings.repository.ts";

const deps = () => ({
  store: {
    logReader: { read: () => [] },
    decisions: new FakeDecisionReader([aDecision()]),
    gateTraces: new FakeGateTraceRepository(),
    traceSettings: new FakeTraceSettingsRepository(),
  },
  clock: new FakeClock(),
});

const GHOST = new ChangeTraceSettingsCommand({ agents: { ghost: "all" } });

describe("gateQueriesModule", () => {
  it("builds the store's use cases and no rule ones without an engine", () => {
    const m = gateQueriesModule({ ...deps(), engine: null });
    expect(m.findDecision.execute(new FindDecisionQuery(1))).toEqual(
      aDecision(),
    );
    expect(m).toHaveProperty("listDecisions");
    expect(m).toHaveProperty("readDecisionTrace");
    expect(m).toHaveProperty("getTraceSettings");
    expect(m.changeTraceSettings.execute(GHOST).agents).toEqual({
      ghost: "all",
    });
    expect(m.rules).toBeUndefined();
  });

  it("builds the rule use cases over an engine and checks agent ids", () => {
    const engine = {
      explained: new FakeExplainedActionPolicy(),
      rules: new FakeRuleReader(),
    };
    const m = gateQueriesModule({ ...deps(), engine });
    expect(Object.keys(m.rules ?? {}).sort()).toEqual([
      "compareActions",
      "explainAction",
      "findAffectedAgents",
      "findRuleEntity",
      "listRules",
      "reevaluateDecision",
    ]);
    expect(m.rules?.listRules.execute(new ListRulesQuery())).toEqual({
      version: { hash: "v1", files: {} },
      entities: [],
    });
    expect(() => m.changeTraceSettings.execute(GHOST)).toThrow(
      InvalidTraceSettingsError,
    );
  });
});
