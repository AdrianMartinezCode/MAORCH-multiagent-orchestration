// @vitest-environment jsdom
// The scroll position belongs to one thread's conversation.
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FakeSource,
  message,
  openThread,
  ready,
  stubPage,
  world,
} from "./page-harness.tsx";

stubPage();

const HEIGHT = 1000;
const tops = new WeakMap<Element, number>();

beforeEach(() => {
  // jsdom has no layout: give every element a height and a scroll position.
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(
    HEIGHT,
  );
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
  Object.defineProperty(HTMLElement.prototype, "scrollTop", {
    configurable: true,
    get() {
      return tops.get(this) ?? 0;
    },
    set(value: number) {
      tops.set(this, value);
    },
  });
});
afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, "scrollTop");
  vi.restoreAllMocks();
});

const box = () => {
  const el = document.querySelector<HTMLElement>(".transcript");
  if (!el) throw new Error("no transcript");
  return el;
};
const scrollUp = () => {
  box().scrollTop = 0;
  fireEvent.scroll(box());
};
const jump = () => screen.queryByRole("button", { name: /Jump to latest/ });

describe("the conversation's scroll", () => {
  it("starts at the latest row in another thread, however the last one was left", async () => {
    for (const n of [1, 2, 3]) {
      world.log.push(
        message({
          id: `m9${n}`,
          thread: "t9",
          body: `More ${n}`,
          createdAt: "2026-11-30T10:00:00.000Z",
        }),
      );
    }
    await ready();
    scrollUp();
    await openThread("Build failed");
    expect(jump()).toBeNull();
    expect(box().scrollTop).toBe(box().scrollHeight);
  });

  it("counts new rows of the same thread while scrolled up", async () => {
    await ready();
    scrollUp();
    const row = message({ id: "m7" });
    if (row.type !== "message") throw new Error("not a message");
    const live = FakeSource.all.find((s) => s.url === "/api/events");
    await act(async () =>
      live?.emit("turn_started", {
        type: "turn_started",
        agent: "planner",
        message: row.message,
      }),
    );
    expect(jump()?.textContent).toContain("1 new");
  });
});
