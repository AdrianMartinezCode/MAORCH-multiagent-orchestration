import type { Finding } from "../../domain/model/finding.ts";

export interface FindingRepository {
  add(finding: Finding): void;
  /** Findings, newest first; `since` is an ISO time, `limit` caps the list. */
  list(filter: {
    target?: string;
    label?: string;
    since?: string;
    limit?: number;
  }): Finding[];
}
