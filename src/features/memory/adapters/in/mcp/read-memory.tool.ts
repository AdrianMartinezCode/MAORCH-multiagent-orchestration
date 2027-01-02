import { defaultMemoryRoot } from "../../../../../adapters/out/definitions/memory-root.ts";
import type { ExternalTool } from "../../../../types.ts";
import { NoteNotFoundError } from "../../../domain/errors/note-not-found.error.ts";
import { FindNoteQuery } from "../../../queries/find-note/find-note.query.ts";
import { AGENT, DATA, NOTE_ID, str } from "./memory.args.ts";
import { noteResponse } from "./note.response.ts";

export const readMemoryTool: ExternalTool = {
  name: "read_memory",
  description: `Reads one note by id, with its topic's description. Read only. ${DATA}`,
  inputSchema: {
    type: "object",
    properties: { agent: AGENT, note_id: NOTE_ID },
    required: ["agent", "note_id"],
  },
  call: async (deps, _caller, args) => {
    const agent = str(args, "agent");
    const found = deps.features.memory.findNote.execute(
      new FindNoteQuery(
        deps.memoryRoot ?? defaultMemoryRoot(),
        agent,
        str(args, "note_id"),
      ),
    );
    if (!found) {
      // The id as it was sent, not trimmed.
      throw new NoteNotFoundError(String(args.note_id), agent);
    }
    return {
      ...noteResponse(found.note),
      description: found.topic.description,
    };
  },
};
