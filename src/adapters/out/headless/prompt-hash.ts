import { createHash } from "node:crypto";

/** What a session keeps of its system prompt, to see that it changed (ADR 0029). */
export const promptHashOf = (system: string) =>
  createHash("sha256").update(system).digest("hex");
