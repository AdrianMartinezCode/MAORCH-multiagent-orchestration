import type { EventPublisher } from "../../../core/shared/event.publisher.ts";
import type {
  EventSubscriber,
  LiveListener,
} from "../../../core/shared/event.subscriber.ts";
import type {
  LiveEvent,
  LiveEventBody,
} from "../../../core/shared/live-event.ts";

/** In-process fan-out of live events. A throwing listener never breaks the emitter. */
export class EventBus implements EventPublisher, EventSubscriber {
  private readonly listeners = new Set<LiveListener>();

  publish(body: LiveEventBody): void {
    const event = { ...body, at: new Date().toISOString() } as LiveEvent;
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // A broken subscriber (e.g. a closed SSE stream) must not fail a turn.
      }
    }
  }

  /** Returns the unsubscribe function. */
  subscribe(listener: LiveListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  get size(): number {
    return this.listeners.size;
  }
}
