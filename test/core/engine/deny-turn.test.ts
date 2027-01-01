import { expect, it } from "vitest";
import { DenyTurnCommand } from "../../../src/core/engine/deny-turn/deny-turn.command.ts";
import { DenyTurnUseCase } from "../../../src/core/engine/deny-turn/deny-turn.use-case.ts";
import type { GateResult } from "../../../src/core/gate/domain/model/gate-result.ts";
import type { AuditLog } from "../../../src/core/gate/ports/out/audit.log.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";

const deny = (check: GateResult) => {
  const log: unknown[][] = [];
  const unitOfWork: UnitOfWork = {
    run: (work) => {
      log.push(["begin"]);
      const result = work();
      log.push(["end"]);
      return result;
    },
  };
  const audit: Pick<AuditLog, "audit"> = {
    audit: (entry) => {
      log.push(["audit", entry]);
    },
  };
  const queue = {
    fail: (id: string, error: string) => {
      log.push(["fail", id, error]);
    },
  };
  new DenyTurnUseCase(unitOfWork, audit, queue).execute(
    new DenyTurnCommand("m1", "writer", check, "denied by turn_limit"),
  );
  return log;
};

const entry = {
  agent: "writer",
  action: "turn",
  args: {},
  decision: "deny",
  rule: "turn_limit/1",
  messageId: "m1",
};

it("audits the refusal and fails the message in one unit of work", () => {
  expect(deny({ decision: "deny", rule: "turn_limit/1" })).toStrictEqual([
    ["begin"],
    ["audit", entry],
    ["fail", "m1", "denied by turn_limit"],
    ["end"],
  ]);
});

it("adds the gate's detail to the audit entry", () => {
  const detail: GateResult["detail"] = {
    base: { decision: "deny", rule: "turn_limit/1" },
    layer: "decide_rule",
    facts: ["turns(9)"],
    rulesVersion: "v1",
  };
  const log = deny({ decision: "deny", rule: "turn_limit/1", detail });
  expect(log[1]).toStrictEqual(["audit", { ...entry, ...detail }]);
});
