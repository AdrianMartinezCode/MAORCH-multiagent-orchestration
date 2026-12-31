import { describe, expect, it } from "vitest";
import { AuthorizeActionCommand } from "../../../src/core/gate/commands/authorize-action/authorize-action.command.ts";
import { AuthorizeActionUseCase } from "../../../src/core/gate/commands/authorize-action/authorize-action.use-case.ts";
import { ActionDeniedError } from "../../../src/core/gate/domain/errors/action-denied.error.ts";
import { RecordingAuditLog } from "../fakes/recording-audit.log.ts";

function setup(decision: "allow" | "deny" | "ask") {
  const auditLog = new RecordingAuditLog();
  const useCase = new AuthorizeActionUseCase(
    { decide: async () => ({ decision, rule: "r", reason: "because" }) },
    auditLog,
  );
  const run = () =>
    useCase.execute(
      new AuthorizeActionCommand("boss", {
        kind: "cancel_task",
        taskId: "t_1",
      }),
    );
  return { run, rows: auditLog.rows };
}

describe("AuthorizeActionUseCase", () => {
  it("audits an allowed action once and resolves", async () => {
    const s = setup("allow");
    await expect(s.run()).resolves.toBeUndefined();
    expect(s.rows).toMatchObject([
      { agent: "boss", decision: "allow", rule: "r" },
    ]);
  });

  it.each([
    ["deny", "denied by r"],
    ["ask", "needs approval by r"],
  ] as const)(
    "audits the %s decision once and throws",
    async (decision, message) => {
      const s = setup(decision);
      const error = await s.run().then(
        () => null,
        (e: Error) => e,
      );
      expect(error).toBeInstanceOf(ActionDeniedError);
      expect(error?.message).toBe(message);
      expect(s.rows).toMatchObject([{ agent: "boss", decision, rule: "r" }]);
    },
  );
});
