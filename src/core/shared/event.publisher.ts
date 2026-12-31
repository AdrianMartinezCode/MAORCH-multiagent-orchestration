import type { LiveEventBody } from "./live-event.ts";

/** Where the core says what is happening. */
export interface EventPublisher {
  /** Stamps the body with the time and tells every listener. Never throws. */
  publish(body: LiveEventBody): void;
}
