/** The feedback with a note review running in this process: one at a time each. */
export class NoteReviewRegistry {
  private readonly underReview = new Set<string>();

  has(feedbackId: string): boolean {
    return this.underReview.has(feedbackId);
  }

  add(feedbackId: string): void {
    this.underReview.add(feedbackId);
  }

  remove(feedbackId: string): void {
    this.underReview.delete(feedbackId);
  }
}
