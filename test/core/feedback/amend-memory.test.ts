import { describe, expect, it } from "vitest";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import type { FindAgentQuery } from "../../../src/core/agent/queries/find-agent/find-agent.query.ts";
import { AmendMemoryCommand } from "../../../src/features/feedback/commands/amend-memory/amend-memory.command.ts";
import { AmendMemoryUseCase } from "../../../src/features/feedback/commands/amend-memory/amend-memory.use-case.ts";
import type { ForgetNoteCommand } from "../../../src/features/memory/commands/forget-note/forget-note.command.ts";
import type { RememberNoteCommand } from "../../../src/features/memory/commands/remember-note/remember-note.command.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import {
  clock,
  doneTask,
  FakeFeedbackRepository,
  FakePort,
  NOW,
  taskPorts,
} from "./fakes.ts";

const setup = (added = true) => {
  const repo = new FakeFeedbackRepository();
  repo.seed();
  const tasks = taskPorts(doneTask());
  const remember = new FakePort((_c: RememberNoteCommand) => ({
    added,
    notes: 2,
  }));
  const forget = new FakePort((_c: ForgetNoteCommand) => ({ notes: 0 }));
  const useCase = new AmendMemoryUseCase(
    repo,
    new FakePort((_q: FindAgentQuery): AgentSpec | null => anAgentSpec()),
    tasks.findTaskChain,
    remember,
    forget,
    clock,
  );
  const amend = (op: "remember" | "forget") =>
    useCase.execute(
      new AmendMemoryCommand(
        {
          kind: "amend_memory",
          feedbackId: "fb_00000001",
          op,
          scope: "role",
          topic: "ci",
          note: "run lint",
        },
        "curator",
        "/mem",
      ),
    );
  return { repo, remember, forget, amend };
};

describe("AmendMemoryUseCase", () => {
  it("saves the note for the rated agent and keeps it as an action", () => {
    const { repo, remember, amend } = setup();
    expect(amend("remember")).toEqual({
      outcome: "saved",
      notes: 2,
      agent: "worker",
    });
    expect(remember.calls[0]).toMatchObject({
      turn: {
        agent: { id: "worker" },
        thread: doneTask().thread,
        memoryRoot: "/mem",
      },
      scope: "role",
      topic: "ci",
      note: "run lint",
      options: { tag: "fb_00000001" },
    });
    expect(repo.get("fb_00000001")?.actions).toEqual([
      {
        kind: "memory",
        op: "remember",
        agent: "worker",
        scope: "role",
        topic: "ci",
        note: "run lint",
        by: "curator",
        at: new Date(NOW).toISOString(),
      },
    ]);
  });

  it("records nothing for a note saved before", () => {
    const { repo, amend } = setup(false);
    expect(amend("remember").outcome).toBe("already_saved");
    expect(repo.get("fb_00000001")?.actions).toEqual([]);
  });

  it("removes a note and keeps that as an action", () => {
    const { repo, forget, amend } = setup();
    expect(amend("forget")).toMatchObject({ outcome: "removed", notes: 0 });
    expect(forget.calls).toHaveLength(1);
    expect(repo.get("fb_00000001")?.actions).toMatchObject([
      { kind: "memory", op: "forget" },
    ]);
  });
});
