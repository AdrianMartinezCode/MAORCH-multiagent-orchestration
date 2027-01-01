// Removes the one note of a topic that contains a text (ADR 0125). Synchronous
// between read and write, as remember is.

import type { Clock } from "../../../../core/shared/clock.ts";
import { workspaceOf } from "../../../../core/task/domain/model/task-workspace.ts";
import type { FindThreadTaskPort } from "../../../../core/task/ports/in/find-thread-task.port.ts";
import { FindThreadTaskQuery } from "../../../../core/task/queries/find-thread-task/find-thread-task.query.ts";
import { AmbiguousNoteError } from "../../domain/errors/ambiguous-note.error.ts";
import { EvalTrialMemoryError } from "../../domain/errors/eval-trial-memory.error.ts";
import { InvalidTopicError } from "../../domain/errors/invalid-topic.error.ts";
import { NoteNotMatchedError } from "../../domain/errors/note-not-matched.error.ts";
import { TopicNotFoundError } from "../../domain/errors/topic-not-found.error.ts";
import {
  keepsNoProject,
  removeNote,
  requiredDir,
} from "../../domain/model/topic.ts";
import { checkTopic, memoryDir } from "../../domain/model/topic-name.ts";
import type { ForgetNotePort } from "../../ports/in/forget-note.port.ts";
import type { TopicRepository } from "../../ports/out/topic.repository.ts";
import type { ForgetNoteCommand } from "./forget-note.command.ts";

export class ForgetNoteUseCase implements ForgetNotePort {
  constructor(
    private readonly topics: Pick<
      TopicRepository,
      "readTopic" | "writeTopic" | "scopeDir"
    >,
    private readonly findThreadTask: FindThreadTaskPort,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ turn, scope, topic, note }: ForgetNoteCommand): { notes: number } {
    const task = this.findThreadTask.execute(
      new FindThreadTaskQuery(turn.thread),
    );
    const repo = workspaceOf(task, turn.agent)?.repo ?? null;
    const agentMem = memoryDir(turn.memoryRoot, turn.agent.id);
    const dir = requiredDir(this.topics.scopeDir(agentMem, repo, scope));
    // After the folder: a trial repo has none and answers as with no project.
    if (scope === "project" && repo !== null && keepsNoProject(repo)) {
      throw new EvalTrialMemoryError();
    }
    const bad = checkTopic(topic);
    if (bad) throw new InvalidTopicError(bad);

    const existing = this.topics.readTopic(dir, topic);
    if (!existing) throw new TopicNotFoundError(scope, topic);
    const { topic: left, hits } = removeNote(existing, note);
    if (hits.length === 0) throw new NoteNotMatchedError(topic, note);
    if (hits.length > 1) throw new AmbiguousNoteError(hits);
    this.topics.writeTopic(dir, left, new Date(this.clock.now()));
    return { notes: left.notes.length };
  }
}
