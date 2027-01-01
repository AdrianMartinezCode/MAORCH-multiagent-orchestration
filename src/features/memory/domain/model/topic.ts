// An agent's notes on one topic (ADR 0125).

export type Topic = {
  name: string;
  description: string;
  always: boolean;
  /** ISO time of the last write, or null when unknown. */
  modified: string | null;
  /** Note lines without the leading `- `, msg tags kept. */
  notes: string[];
  readOnly?: boolean;
};

/** One project folder of an agent's memory. */
export type ProjectFolder = {
  key: string;
  dir: string;
  /** The repo path in the folder's `.path`, or null. */
  path: string | null;
};
