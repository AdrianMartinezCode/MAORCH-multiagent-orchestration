import type { Trace } from "../../domain/model/gate-trace.ts";

/** The stored traces (ADR 0153); each is one decision's proof tree. */
export interface GateTraceRepository {
  /**
   * The trace, or null when it was never kept or was pruned. Throws on a stored
   * one that cannot be read.
   */
  read(id: number): Trace | null;
  /** How many traces are kept and their stored (compressed) bytes, the unit of the retention cap. */
  stats(): { traces: number; bytes: number };
  /** The retention caps: compressed bytes and days. */
  limits(): { maxBytes: number; maxDays: number };
}
