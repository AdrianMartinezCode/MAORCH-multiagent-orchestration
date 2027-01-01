import { afterAll, expect, it } from "vitest";
import { SettleApprovalCommand } from "../../src/core/approval/commands/settle-approval/settle-approval.command.ts";
import { DENY, World } from "./world.ts";

const world = new World();
afterAll(() => world.cleanup());

it("a denied call runs no effect, writes one deny audit row and settle's text", async () => {
  const r = await world.call(
    "send_message",
    { to: "builder", body: "hi" },
    DENY,
  );
  expect(r.ctx.outgoing).toEqual([]);
  expect(r.audit).toHaveLength(1);
  expect(r.audit[0]).toMatchObject({
    action: "send_message",
    decision: "deny",
  });
  const input = r.gateInputs[0];
  if (!input) throw new Error("gate not called");
  const { text } = r.ctx.approvals.settle.execute(
    new SettleApprovalCommand(
      input,
      DENY,
      { action: "send_message", args: { to: "builder", body: "hi" } },
      r.ctx.trigger,
    ),
  );
  expect(r.outcome).toEqual({ content: text, decision: DENY });
});
