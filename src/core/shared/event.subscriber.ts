import type { LiveEvent } from "./live-event.ts";

export type LiveListener = (e: LiveEvent) => void;

/** Where the page, the open turns and the task log listen to what is published. */
export interface EventSubscriber {
  /** Returns the unsubscribe function. */
  subscribe(listener: LiveListener): () => void;
}
