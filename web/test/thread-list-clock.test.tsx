// @vitest-environment jsdom
// The elapsed time of a running thread moves by itself.
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThreadList } from "../src/components/ThreadList.tsx";
import { initialState } from "../src/model.ts";

const START = Date.parse("2026-12-09T12:00:00.000Z");
let visibility: DocumentVisibilityState;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visibility,
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const show = (running: boolean) =>
  render(
    <ThreadList
      state={initialState}
      threads={[
        {
          id: "t1",
          root: "human",
          title: "Plan the work",
          messages: 1,
          lastAt: new Date(START - 10_000).toISOString(),
          active: running ? 1 : 0,
          activeAgents: running ? ["planner"] : [],
          needsYou: 0,
          failed: false,
        },
      ]}
      selected={null}
      onSelect={() => {}}
    />,
  );
const who = () => document.querySelector(".who")?.textContent;
const pass = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
const turnPage = (to: DocumentVisibilityState) =>
  act(async () => {
    visibility = to;
    document.dispatchEvent(new Event("visibilitychange"));
  });

describe("the thread list's clock", () => {
  it("advances the elapsed time of a running thread", async () => {
    show(true);
    expect(who()).toContain("10s");
    await pass(60_000);
    expect(who()).toContain("1m");
  });

  it("sets no timer when nothing runs", () => {
    show(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("stops while the page is hidden and is current again when shown", async () => {
    show(true);
    await turnPage("hidden");
    expect(vi.getTimerCount()).toBe(0);
    await pass(60_000);
    await turnPage("visible");
    expect(who()).toContain("1m");
  });
});
