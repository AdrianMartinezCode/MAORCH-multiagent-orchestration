import type {
  NoteReview,
  NoteReviewInput,
} from "../../domain/model/note-review.ts";

export interface NoteReviewerGateway {
  /** Never throws: a call that did not work is the verdict `failed`. */
  review(input: NoteReviewInput): Promise<NoteReview>;
}
