// The engine's timer: at once and every 2 seconds, never two ticks at a time.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startRunTimer } from "../../../src/features/workflows/adapters/in/server/run-timer.ts";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the run timer", () => {
  it("ticks at once, never overlaps, and stopping waits for the tick", async () => {
    let ticks = 0;
    let end = () => {};
    const stop = startRunTimer({
      execute: () => {
        ticks++;
        return new Promise<void>((resolve) => {
          end = resolve;
        });
      },
    });
    expect(ticks).toBe(1);
    await vi.advanceTimersByTimeAsync(6000);
    expect(ticks).toBe(1);
    end();
    await vi.advanceTimersByTimeAsync(2000);
    expect(ticks).toBe(2);

    let stopped = false;
    const stopping = stop().then(() => {
      stopped = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false);
    end();
    await stopping;
    await vi.advanceTimersByTimeAsync(6000);
    expect(ticks).toBe(2);
  });
});
