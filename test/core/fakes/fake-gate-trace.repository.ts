import type { Trace } from "../../../src/core/gate/domain/model/gate-trace.ts";
import type { GateTraceRepository } from "../../../src/core/gate/ports/out/gate-trace.repository.ts";

export class FakeGateTraceRepository implements GateTraceRepository {
  readonly traces = new Map<number, string>();
  bytes = 0;
  caps = { maxBytes: 1000, maxDays: 30 };

  /** Parsed, as stored traces are read: a broken one throws `SyntaxError`. */
  read(id: number): Trace | null {
    const json = this.traces.get(id);
    return json === undefined ? null : (JSON.parse(json) as Trace);
  }

  stats(): { traces: number; bytes: number } {
    return { traces: this.traces.size, bytes: this.bytes };
  }

  limits(): { maxBytes: number; maxDays: number } {
    return this.caps;
  }
}
