// Which instances of an agent the list shows, and in what order.

/** At most this many instances are listed. */
export const LISTED_INSTANCES = 20;

/** What the order is decided from, all of it in the database. */
export type InstanceRank = {
  folder: string;
  running: boolean;
  pending: number;
  /** ISO 8601, of the last message of the thread; null without one. */
  lastMessageAt: string | null;
};

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Running first, then pending work, then the newest last message; one without
 * messages last; ties by folder name.
 */
const byWork = (a: InstanceRank, b: InstanceRank) =>
  Number(b.running) - Number(a.running) ||
  Number(b.pending > 0) - Number(a.pending > 0) ||
  compare(b.lastMessageAt ?? "", a.lastMessageAt ?? "") ||
  compare(a.folder, b.folder);

/** The instances to list, in order. */
export const listedInstances = <T extends InstanceRank>(
  all: readonly T[],
): T[] => [...all].sort(byWork).slice(0, LISTED_INSTANCES);
