// Saves one note to a topic (ADR 0125). Synchronous, with no await between read
// and write: turns share one process, so no two interleave.

import type { Clock } from "../../../../core/shared/clock.ts";
import { workspaceOf } from "../../../../core/task/domain/model/task-workspace.ts";
import type { FindThreadTaskPort } from "../../../../core/task/ports/in/find-thread-task.port.ts";
import { FindThreadTaskQuery } from "../../../../core/task/queries/find-thread-task/find-thread-task.query.ts";
import { EvalTrialMemoryError } from "../../domain/errors/eval-trial-memory.error.ts";
import { InvalidTopicError } from "../../domain/errors/invalid-topic.error.ts";
import { NoteTooLongError } from "../../domain/errors/note-too-long.error.ts";
import { TopicDescriptionRequiredError } from "../../domain/errors/topic-description-required.error.ts";
import { TopicFullError } from "../../domain/errors/topic-full.error.ts";
import {
  NOTE_MAX,
  TOPIC_NOTES_MAX,
} from "../../domain/model/memory-section.ts";
import {
  addNote,
  keepsNoProject,
  noteText,
  requiredDir,
  type Topic,
} from "../../domain/model/topic.ts";
import { checkTopic, memoryDir } from "../../domain/model/topic-name.ts";
import type { RememberNotePort } from "../../ports/in/remember-note.port.ts";
import type { TopicRepository } from "../../ports/out/topic.repository.ts";
import type { RememberNoteCommand } from "./remember-note.command.ts";

export class RememberNoteUseCase implements RememberNotePort {
  constructor(
    private readonly topics: Pick<
      TopicRepository,
      "readTopic" | "writeTopic" | "scopeDir"
    >,
    private readonly findThreadTask: FindThreadTaskPort,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ turn, scope, topic, note, options }: RememberNoteCommand): {
    added: boolean;
    notes: number;
  } {
    const task = this.findThreadTask.execute(
      new FindThreadTaskQuery(turn.thread),
    );
    const repo = workspaceOf(task, turn.agent)?.repo ?? null;
    const agentMem = memoryDir(turn.memoryRoot, turn.agent.id);
    const found = this.topics.scopeDir(agentMem, repo, scope);
    // A repo and still no folder: one that keeps no project memory. A trial's
    // folder may have one, the replayed repo's, which it does not change.
    if (
      scope === "project" &&
      repo !== null &&
      (found === null || keepsNoProject(repo))
    ) {
      throw new EvalTrialMemoryError();
    }
    const dir = requiredDir(found);
    const bad = checkTopic(topic);
    if (bad) throw new InvalidTopicError(bad);
    const text = note.replace(/\s+/g, " ").trim();
    if (text.length > NOTE_MAX) throw new NoteTooLongError(text.length);

    const { description, always, tag } = options;
    const existing = this.topics.readTopic(dir, topic);
    if (!existing && !description) {
      throw new TopicDescriptionRequiredError(topic);
    }
    const before: Topic = {
      ...(existing ?? {
        name: topic,
        description: "",
        always: false,
        modified: null,
        notes: [],
      }),
      ...(description && { description }),
      ...(always !== undefined && { always }),
    };
    const fresh = !before.notes.some((n) => noteText(n) === text);
    if (fresh && before.notes.length >= TOPIC_NOTES_MAX) {
      throw new TopicFullError(topic);
    }
    const after = addNote(before, text, tag);
    const changed =
      after !== before || description !== undefined || always !== undefined;
    if (changed) {
      // Only now create the project folder and its `.path`.
      const target = this.topics.scopeDir(agentMem, repo, scope, true);
      this.topics.writeTopic(
        requiredDir(target),
        after,
        new Date(this.clock.now()),
      );
    }
    return { added: changed && fresh, notes: after.notes.length };
  }
}
