/** Stops a thread's flow (ADR 0058). */
export class CancelThreadCommand {
  constructor(readonly thread: string) {}
}
