// The feedback a note's tag names. Feedback depends on memory, so memory does
// not ask feedback: it declares what it reads, and feedback's repository
// implements it.

export interface FeedbackOriginReader {
  /** The rated task and when the feedback was first given; null when unknown. */
  get(id: string): { taskId: string; createdAt: string } | null;
}
