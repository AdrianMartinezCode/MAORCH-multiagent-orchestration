import type { ScheduleRepository } from "../../../src/core/schedule/ports/out/schedule.repository.ts";

export class FakeScheduleRepository implements ScheduleRepository {
  private readonly fired = new Map<string, string>();

  lastFired(name: string): string | null {
    return this.fired.get(name) ?? null;
  }

  setFired(name: string, at: string): void {
    this.fired.set(name, at);
  }
}
