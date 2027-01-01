import type { AuditLog } from "../../gate/ports/out/audit.log.ts";
import type { RefuseToolUseCommand } from "./refuse-tool-use.command.ts";
import type { RefuseToolUsePort } from "./refuse-tool-use.port.ts";

export class RefuseToolUseUseCase implements RefuseToolUsePort {
  constructor(private readonly auditLog: Pick<AuditLog, "audit">) {}

  execute({ agent, messageId, tool, args, rule }: RefuseToolUseCommand): void {
    this.auditLog.audit({
      agent,
      action: `tool:${tool || "unknown"}`,
      args,
      decision: "deny",
      rule,
      messageId,
    });
  }
}
