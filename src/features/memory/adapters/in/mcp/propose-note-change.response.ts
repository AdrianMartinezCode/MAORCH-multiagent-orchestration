import type { MemoryChange } from "../../../domain/model/note-change.ts";

export type ProposeNoteChangeResponse = {
  change: MemoryChange;
  status: "proposed";
  next: string;
};

export const proposedResponse = (
  agent: string,
  change: MemoryChange,
): ProposeNoteChangeResponse => ({
  change,
  status: "proposed",
  next: `Ask the human to confirm it on the Memory page (/memory?agent=${agent}) or run: pnpm cli memory confirm ${change.id}. Nothing changed yet.`,
});
