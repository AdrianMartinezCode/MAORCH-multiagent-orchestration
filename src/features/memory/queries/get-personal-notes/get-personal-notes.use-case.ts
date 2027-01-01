import type { ClaudeNotes } from "../../domain/model/personal-notes.ts";
import type { GetPersonalNotesPort } from "../../ports/in/get-personal-notes.port.ts";
import type { PersonalNotesReader } from "../../ports/out/personal-notes.reader.ts";
import type { GetPersonalNotesQuery } from "./get-personal-notes.query.ts";

export class GetPersonalNotesUseCase implements GetPersonalNotesPort {
  constructor(
    private readonly personalNotes: Pick<PersonalNotesReader, "notesFor">,
  ) {}

  execute({ repo }: GetPersonalNotesQuery): ClaudeNotes {
    return this.personalNotes.notesFor(repo);
  }
}
