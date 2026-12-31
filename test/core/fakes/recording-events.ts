import type { LiveEventBody } from "../../../src/core/domain/events.ts";
import type { EventPublisher } from "../../../src/ports/events.ts";

export class RecordingEvents implements EventPublisher {
  readonly emitted: LiveEventBody[] = [];

  constructor(private readonly onEmit?: (body: LiveEventBody) => void) {}

  emit(body: LiveEventBody): void {
    this.emitted.push(body);
    this.onEmit?.(body);
  }

  subscribe(): () => void {
    return () => {};
  }
}
