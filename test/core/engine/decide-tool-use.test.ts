// A tool call that Claude Code runs: gated, audited, kept as a turn step and
// published as a live event.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { FsAgentFolderReader } from "../../../src/adapters/out/definitions/fs-agent-folder.reader.ts";
import { systemIds } from "../../../src/adapters/out/system/ids.ts";
import type { SettleApprovalPort } from "../../../src/core/approval/ports/in/settle-approval.port.ts";
import { DecideToolUseCommand } from "../../../src/core/engine/decide-tool-use/decide-tool-use.command.ts";
import { DecideToolUseUseCase } from "../../../src/core/engine/decide-tool-use/decide-tool-use.use-case.ts";
import { OpenTurnRegistry } from "../../../src/core/engine/open-turn.registry.ts";
import type { AuditEntry } from "../../../src/core/gate/domain/model/audit-entry.ts";
import type { GateDecision } from "../../../src/core/gate/domain/model/gate-result.ts";
import type { ActionPolicy } from "../../../src/core/gate/ports/out/action.policy.ts";
import type { AuditLog } from "../../../src/core/gate/ports/out/audit.log.ts";
import type { GetThreadContextPort } from "../../../src/core/message/ports/in/get-thread-context.port.ts";
import type { EventPublisher } from "../../../src/core/shared/event.publisher.ts";
import type { LiveEventBody } from "../../../src/core/shared/live-event.ts";

const dir = mkdtempSync(join(tmpdir(), "decide-tool-use-test-"));
writeFileSync(
  join(dir, "agent.md"),
  "---\nroute: claude-code\nworkspace: repo\nbash: [ls]\n---\nCode.\n",
);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

async function decide(decision: GateDecision, subagent?: string) {
  const audited: AuditEntry[] = [];
  const published: LiveEventBody[] = [];
  const auditLog: AuditLog = { audit: (entry) => void audited.push(entry) };
  const gate: ActionPolicy = {
    decide: async () => ({ decision, rule: "bash_allowed/2" }),
  };
  const settleApproval: SettleApprovalPort = {
    execute: ({ result }) => ({ result, text: `${result.decision} text` }),
  };
  const getThreadContext: GetThreadContextPort = {
    execute: () => ({ id: "t1", hops: 1, turns: 0 }),
  };
  const events: EventPublisher = {
    publish: (body) => void published.push(body),
  };
  const turn = new OpenTurnRegistry(systemIds).open({
    agent: new FsAgentFolderReader({ dir }),
    message: {
      id: "m1",
      thread: "t1",
      from: "human",
      to: "coder",
      kind: "tell",
      body: "fix it",
      hops: 1,
      createdAt: "2027-01-01T00:00:00.000Z",
    },
    workdir: dir,
  });
  const useCase = new DecideToolUseUseCase(
    auditLog,
    gate,
    settleApproval,
    getThreadContext,
    events,
  );
  const reply = await useCase.execute(
    new DecideToolUseCommand(turn, {
      tool: "Bash",
      input: { command: "ls" },
      id: "call-1",
      ...(subagent !== undefined && { subagent }),
    }),
  );
  return { reply, audited, published, turn };
}

const step = (decision: GateDecision) => ({
  kind: "tool_call",
  id: "call-1",
  name: "Bash",
  args: { command: "ls" },
  result: `${decision} text`,
  decision: { decision, rule: "bash_allowed/2" },
});

const event = (decision: GateDecision) => ({
  type: "tool_result",
  agent: expect.any(String),
  messageId: "m1",
  call: { id: "call-1", name: "Bash", args: { command: "ls" } },
  result: `${decision} text`,
  decision: { decision, rule: "bash_allowed/2" },
});

describe("DecideToolUseUseCase", () => {
  it("audits an allowed call, keeps its step and publishes its result", async () => {
    const { reply, audited, published, turn } = await decide("allow");

    expect(reply.result.decision).toBe("allow");
    expect(reply.text).toBe("allow text");
    expect(audited).toHaveLength(1);
    expect(turn.steps).toStrictEqual([step("allow")]);
    expect(published).toStrictEqual([event("allow")]);
  });

  it("audits a denied call, keeps its step and publishes its result", async () => {
    const { reply, audited, published, turn } = await decide("deny");

    expect(reply.result.decision).toBe("deny");
    expect(reply.text).toBe("deny text");
    expect(audited).toHaveLength(1);
    expect(turn.steps).toStrictEqual([step("deny")]);
    expect(published).toStrictEqual([event("deny")]);
  });

  it("tags a subagent call's step and event with its parent", async () => {
    const { published, turn } = await decide("allow", "sub-1");

    expect(turn.steps).toStrictEqual([
      { ...step("allow"), parent: "task:sub-1" },
    ]);
    expect(published).toStrictEqual([
      { ...event("allow"), parent: "task:sub-1" },
    ]);
  });
});
