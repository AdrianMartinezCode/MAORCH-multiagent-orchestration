// Reads one of the human's Claude Code notes for the turn's project (ADR 0151).

import { workspaceOf } from "../../../../core/task/domain/model/task-workspace.ts";
import type { FindThreadTaskPort } from "../../../../core/task/ports/in/find-thread-task.port.ts";
import { FindThreadTaskQuery } from "../../../../core/task/queries/find-thread-task/find-thread-task.query.ts";
import { InvalidTopicError } from "../../domain/errors/invalid-topic.error.ts";
import { NoProjectError } from "../../domain/errors/no-project.error.ts";
import { PersonalNoteNotFoundError } from "../../domain/errors/personal-note-not-found.error.ts";
import {
  type ClaudeNote,
  checkClaudeTopic,
} from "../../domain/model/personal-notes.ts";
import type { RecallPersonalNotePort } from "../../ports/in/recall-personal-note.port.ts";
import type { PersonalNotesReader } from "../../ports/out/personal-notes.reader.ts";
import type { ProjectRepoReader } from "../../ports/out/project-repo.reader.ts";
import type { RecallPersonalNoteQuery } from "./recall-personal-note.query.ts";

export class RecallPersonalNoteUseCase implements RecallPersonalNotePort {
  constructor(
    private readonly personalNotes: Pick<PersonalNotesReader, "notesFor">,
    private readonly findThreadTask: FindThreadTaskPort,
    private readonly repos: ProjectRepoReader,
  ) {}

  execute({ turn, topic }: RecallPersonalNoteQuery): ClaudeNote {
    const task = this.findThreadTask.execute(
      new FindThreadTaskQuery(turn.thread),
    );
    const workspace = workspaceOf(task, turn.agent)?.repo ?? null;
    if (workspace === null) throw new NoProjectError();
    const checked = checkClaudeTopic(topic);
    if ("error" in checked) throw new InvalidTopicError(checked.error);
    const repo = this.repos.projectRepo(workspace);
    const { notes } = this.personalNotes.notesFor(repo);
    const note = notes.find((n) => n.file === checked.file);
    if (!note) {
      const files = notes.map((n) => n.file);
      throw new PersonalNoteNotFoundError(checked.file, files);
    }
    return note;
  }
}
