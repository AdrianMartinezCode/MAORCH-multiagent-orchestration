// Writes or removes a note of the rated agent's memory, for the project of the
// rated task; the feedback id tags the note as its provenance (ADR 0126).

import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { Clock } from "../../../../core/shared/clock.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { ForgetNoteCommand } from "../../../memory/commands/forget-note/forget-note.command.ts";
import { RememberNoteCommand } from "../../../memory/commands/remember-note/remember-note.command.ts";
import type { MemoryTurn } from "../../../memory/domain/model/memory-turn.ts";
import type { ForgetNotePort } from "../../../memory/ports/in/forget-note.port.ts";
import type { RememberNotePort } from "../../../memory/ports/in/remember-note.port.ts";
import { FeedbackNotFoundError } from "../../domain/errors/feedback-not-found.error.ts";
import { RatedAgentGoneError } from "../../domain/errors/rated-agent-gone.error.ts";
import type { AmendMemory } from "../../domain/model/proposed-note.ts";
import type {
  AmendedMemory,
  AmendMemoryPort,
} from "../../ports/in/amend-memory.port.ts";
import type { FeedbackRepository } from "../../ports/out/feedback.repository.ts";
import type { AmendMemoryCommand } from "./amend-memory.command.ts";

export class AmendMemoryUseCase implements AmendMemoryPort {
  constructor(
    private readonly feedback: Pick<FeedbackRepository, "get" | "addAction">,
    private readonly findAgent: FindAgentPort,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly rememberNote: RememberNotePort,
    private readonly forgetNote: ForgetNotePort,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ action, by, memoryRoot }: AmendMemoryCommand): AmendedMemory {
    const f = this.feedback.get(action.feedbackId);
    if (!f) throw new FeedbackNotFoundError(action.feedbackId);
    const spec = this.findAgent.execute(new FindAgentQuery(f.agent));
    if (!spec) throw new RatedAgentGoneError(f.agent);
    const [rated] = this.findTaskChain.execute(
      new FindTaskChainQuery(f.taskId),
    );
    const thread = rated?.thread ?? `task:${f.taskId}`;
    const written = this.write(
      action,
      { agent: spec, thread, memoryRoot },
      f.id,
    );
    if (written.outcome !== "already_saved") {
      this.feedback.addAction(f.id, {
        kind: "memory",
        op: action.op,
        agent: f.agent,
        scope: action.scope,
        topic: action.topic,
        note: action.note,
        by,
        at: new Date(this.clock.now()).toISOString(),
      });
    }
    return { ...written, agent: f.agent };
  }

  private write(
    { op, scope, topic, note, description }: AmendMemory,
    turn: MemoryTurn,
    tag: string,
  ): Omit<AmendedMemory, "agent"> {
    if (op === "forget") {
      const { notes } = this.forgetNote.execute(
        new ForgetNoteCommand(turn, scope, topic, note),
      );
      return { outcome: "removed", notes };
    }
    const { added, notes } = this.rememberNote.execute(
      new RememberNoteCommand(turn, scope, topic, note, {
        ...(description && { description }),
        tag,
      }),
    );
    return { outcome: added ? "saved" : "already_saved", notes };
  }
}
