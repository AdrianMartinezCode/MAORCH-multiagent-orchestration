import type { EventPublisher } from "../../../src/core/shared/event.publisher.ts";
import type { LiveEventBody } from "../../../src/core/shared/live-event.ts";

export class RecordingEvents implements EventPublisher {
  readonly emitted: LiveEventBody[] = [];

  constructor(private readonly onEmit?: (body: LiveEventBody) => void) {}

  publish(body: LiveEventBody): void {
    this.emitted.push(body);
    this.onEmit?.(body);
  }

  subscribe(): () => void {
    return () => {};
  }
}
