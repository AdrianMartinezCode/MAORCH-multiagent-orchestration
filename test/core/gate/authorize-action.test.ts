import { describe, expect, it } from "vitest";
import { newEffectSink } from "../../../src/core/app/chain/run.ts";
import { AuthorizeActionCommand } from "../../../src/core/gate/commands/authorize-action/authorize-action.command.ts";
import { AuthorizeActionUseCase } from "../../../src/core/gate/commands/authorize-action/authorize-action.use-case.ts";
import { ActionDeniedError } from "../../../src/core/gate/domain/errors/action-denied.error.ts";
import { recordingEffects } from "../../support/tasks.ts";
import { RecordingAuditLog } from "../fakes/recording-audit.log.ts";

function setup(decision: "allow" | "deny") {
  const auditLog = new RecordingAuditLog();
  const effects = newEffectSink();
  const useCase = recordingEffects(
    new AuthorizeActionUseCase(
      { decide: async () => ({ decision, rule: "r", reason: "because" }) },
      auditLog,
    ),
    effects,
  );
  const run = () =>
    useCase.execute(
      new AuthorizeActionCommand(
        "boss",
        { kind: "cancel_task", taskId: "t_1" },
        "http",
      ),
    );
  return { run, rows: auditLog.rows, effects };
}

describe("AuthorizeActionUseCase", () => {
  it("audits an allowed action once and records its effect", async () => {
    const s = setup("allow");
    await s.run();
    expect(s.rows).toHaveLength(1);
    expect(s.effects.effects).toEqual([{ kind: "cancel_task" }]);
  });

  it("audits a denied action, throws and records no effect", async () => {
    const s = setup("deny");
    const error = await s.run().then(
      () => null,
      (e: Error) => e,
    );
    expect(error).toBeInstanceOf(ActionDeniedError);
    expect(error?.message).toBe("denied by r");
    expect(s.rows).toMatchObject([
      { agent: "boss", decision: "deny", rule: "r" },
    ]);
    expect(s.effects.effects).toEqual([]);
  });
});
