import { expect, it } from "vitest";
import { RefuseToolUseCommand } from "../../../src/core/engine/refuse-tool-use/refuse-tool-use.command.ts";
import { RefuseToolUseUseCase } from "../../../src/core/engine/refuse-tool-use/refuse-tool-use.use-case.ts";
import type { AuditEntry } from "../../../src/core/gate/domain/model/audit-entry.ts";
import type { AuditLog } from "../../../src/core/gate/ports/out/audit.log.ts";

const setup = () => {
  const written: AuditEntry[] = [];
  const auditLog: Pick<AuditLog, "audit"> = {
    audit: (entry) => {
      written.push(entry);
    },
  };
  const refuse = (tool: string) =>
    new RefuseToolUseUseCase(auditLog).execute(
      new RefuseToolUseCommand(
        "planner",
        "m1",
        tool,
        { CommandLine: "ls" },
        "antigravity_tool_map",
      ),
    );
  return { written, refuse };
};

const entry = {
  agent: "planner",
  args: { CommandLine: "ls" },
  decision: "deny",
  rule: "antigravity_tool_map",
  messageId: "m1",
};

it("writes one deny entry for the refused call", () => {
  const { written, refuse } = setup();
  refuse("run_command");
  expect(written).toStrictEqual([{ ...entry, action: "tool:run_command" }]);
});

it("names a call with an empty tool name tool:unknown", () => {
  const { written, refuse } = setup();
  refuse("");
  expect(written).toStrictEqual([{ ...entry, action: "tool:unknown" }]);
});
