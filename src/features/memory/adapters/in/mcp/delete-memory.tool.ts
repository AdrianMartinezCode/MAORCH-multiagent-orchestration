import { defaultMemoryRoot } from "../../../../../adapters/out/definitions/memory-root.ts";
import type { ExternalTool } from "../../../../types.ts";
import { ProposeNoteChangeCommand } from "../../../commands/propose-note-change/propose-note-change.command.ts";
import { AGENT, DATA, NOTE_ID, PROPOSES, str } from "./memory.args.ts";
import { proposedResponse } from "./propose-note-change.response.ts";

export const deleteMemoryTool: ExternalTool = {
  name: "delete_memory",
  description: `Proposes deleting one note. ${PROPOSES} ${DATA}`,
  inputSchema: {
    type: "object",
    properties: { agent: AGENT, note_id: NOTE_ID },
    required: ["agent", "note_id"],
  },
  call: async (deps, caller, args) => {
    const agent = str(args, "agent");
    const change = deps.features.memory.proposeNoteChange.execute(
      new ProposeNoteChangeCommand(
        deps.memoryRoot ?? defaultMemoryRoot(),
        caller,
        agent,
        str(args, "note_id"),
        { op: "delete" },
      ),
    );
    return proposedResponse(agent, change);
  },
};
