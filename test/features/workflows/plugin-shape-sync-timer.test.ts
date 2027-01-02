import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startPluginShapeSync } from "../../../src/features/workflows/adapters/in/server/sync-plugins.ts";

describe("the server's sync of plugin shapes", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const problem = { shape: "audio.one", problem: "broken" };

  it("syncs at the start and again later, and tells a problem once", () => {
    const execute = vi.fn(() => ({ changes: [], problems: [problem] }));
    const stop = startPluginShapeSync({ execute }, 1000);
    expect(execute).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(2000);
    expect(execute).toHaveBeenCalledTimes(3);
    expect(console.warn).toHaveBeenCalledTimes(1);

    stop();
    vi.advanceTimersByTime(5000);
    expect(execute).toHaveBeenCalledTimes(3);
  });

  it("stops nothing when a sync throws", () => {
    const execute = vi.fn(() => {
      throw new Error("no store");
    });
    const stop = startPluginShapeSync({ execute }, 1000);
    vi.advanceTimersByTime(1000);

    expect(execute).toHaveBeenCalledTimes(2);
    stop();
  });
});
