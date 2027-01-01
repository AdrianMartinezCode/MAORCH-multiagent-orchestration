import type { Clock } from "../../../src/core/shared/clock.ts";

/** `sleep` moves the clock's own time; `every` never fires. */
export class FakeClock implements Clock {
  time = 0;

  now(): number {
    return this.time;
  }

  async sleep(ms: number): Promise<void> {
    this.time += ms;
  }

  every(): () => void {
    return () => {};
  }
}
