import type {
  ChangeStatus,
  MemoryChange,
  NewMemoryChange,
} from "../../domain/model/note-change.ts";

export interface NoteChangeRepository {
  /** Stores the proposal and marks an earlier pending one for the same agent and note `replaced`. */
  propose(c: NewMemoryChange): MemoryChange;
  get(id: string): MemoryChange | null;
  /** Pending changes, oldest first, of one agent or of all. */
  pending(agent?: string): MemoryChange[];
  /** Every change, newest first. */
  all(agent?: string): MemoryChange[];
  /** Sets the outcome of a change, decided `at` that ISO time. */
  decide(
    id: string,
    status: Exclude<ChangeStatus, "pending">,
    by: string,
    at: string,
    reason?: string,
  ): MemoryChange;
}

/** What code that reads or writes changes takes. */
export type MemoryChangeRepos = {
  readonly memoryChanges: NoteChangeRepository;
};

// The feature adds its repository to the store port; core never names it.
declare module "../../../../ports/store/store.ts" {
  interface FeatureRepositories extends MemoryChangeRepos {}
}
