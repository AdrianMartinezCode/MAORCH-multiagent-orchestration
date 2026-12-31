import type { Envelope } from "../../../domain/types.ts";

export class StartTaskRunCommand {
  constructor(readonly message: Envelope) {}
}
