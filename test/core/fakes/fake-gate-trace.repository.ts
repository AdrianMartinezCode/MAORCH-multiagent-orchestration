import type { GateTraceRepository } from "../../../src/core/gate/ports/out/gate-trace.repository.ts";

export class FakeGateTraceRepository implements GateTraceRepository {
  readonly traces = new Map<number, string>();
  bytes = 0;
  caps = { maxBytes: 1000, maxDays: 30 };

  read(id: number): string | null {
    return this.traces.get(id) ?? null;
  }

  stats(): { traces: number; bytes: number } {
    return { traces: this.traces.size, bytes: this.bytes };
  }

  limits(): { maxBytes: number; maxDays: number } {
    return this.caps;
  }
}
