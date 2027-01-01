import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type RoutingSandbox,
  startRoutingSandbox,
} from "../../scripts/sandbox-routing.ts";

// Where the transcript is scrolled while the message box grows and shrinks and
// the window is resized, against `pnpm sandbox:routing`'s setup (no model
// calls). The cases share one long thread; each sets its own start state.

const WIDE = { width: 1440, height: 900 };
const TALL_TEXT = Array.from({ length: 12 }, (_, i) => `tall line ${i + 1}`);
let root: string;
let sandbox: RoutingSandbox;
let browser: Browser;
let page: Page;

const transcript = () => page.locator(".transcript");
const box = () => page.getByRole("textbox", { name: /message to steady/ });
const replies = () =>
  page.locator("article.bubble.theirs", { hasText: "Answer from backup" });
const jump = () => page.getByRole("button", { name: /Jump to latest/ });

/** Two animation frames, so that layout and scroll handlers have run. */
async function settle() {
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
}

const scrollTop = () => transcript().evaluate((el) => el.scrollTop);
const distanceFromEnd = () =>
  transcript().evaluate(
    (el) => el.scrollHeight - el.scrollTop - el.clientHeight,
  );

/** Puts the reader `gap` pixels from the end and waits for the scroll event. */
async function scrollToGap(gap: number) {
  await transcript().evaluate(
    (el, gap) =>
      new Promise<void>((resolve) => {
        const target = el.scrollHeight - el.clientHeight - gap;
        if (Math.abs(el.scrollTop - target) < 1) return resolve();
        el.addEventListener("scroll", () => resolve(), { once: true });
        el.scrollTop = target;
      }),
    gap,
  );
  await settle();
}

async function clearBox() {
  await box().click();
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Backspace");
  await settle();
}

/** The start state of a case: wide window, empty box, reader `gap` from the end. */
async function startAt(gap: number) {
  await page.setViewportSize(WIDE);
  await clearBox();
  // Retried: a late row of the last reply can render, and pin the reader to the
  // end, before the scroll event of this move is handled.
  await expect
    .poll(async () => {
      await scrollToGap(gap);
      return Math.abs((await distanceFromEnd()) - gap);
    })
    .toBeLessThanOrEqual(2);
}

/** Types 12 lines with real keys, so that every keystroke re-measures the box. */
async function typeTallMessage() {
  await box().click();
  for (const [i, line] of TALL_TEXT.entries()) {
    if (i > 0) await page.keyboard.press("Shift+Enter");
    await page.keyboard.type(line);
  }
  await settle();
}

/** Puts 12 lines in the box in one step, as a paste does. */
async function pasteTallMessage() {
  await box().click();
  await box().fill(TALL_TEXT.join("\n\n"));
  await settle();
}

/** Sends what is in the box and waits for the reply bubble. */
async function sendAndAwaitReply() {
  const count = await replies().count();
  await box().press("Enter");
  await replies().nth(count).waitFor();
  await settle();
}

beforeAll(async () => {
  mkdirSync("data/browser", { recursive: true });
  root = mkdtempSync(join(tmpdir(), "e2e-transcript-scroll-"));
  sandbox = await startRoutingSandbox({ root, port: 0 });
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: WIDE });
  await page.goto(sandbox.url);
  await page.getByRole("navigation", { name: "Threads" }).waitFor();
  await page.getByRole("button", { name: "New thread" }).click();
  await page.locator(".post select").selectOption("steady");
  for (let n = 1; n <= 20; n++) {
    await box().fill(
      Array.from({ length: 8 }, (_, i) => `message ${n}, row ${i}`).join("\n"),
    );
    await sendAndAwaitReply();
    const room = await transcript().evaluate(
      (el) => el.scrollHeight - el.clientHeight,
    );
    if (room > 900) return;
  }
  throw new Error("the transcript never got long enough to scroll");
}, 90_000);

afterAll(async () => {
  await browser?.close();
  await sandbox?.close();
  rmSync(root, { recursive: true, force: true });
});

describe("transcript scroll position", () => {
  it.each([
    ["typed", typeTallMessage],
    ["pasted", pasteTallMessage],
  ])(
    "a reader at the bottom stays there while a tall message is %s and sent",
    async (_, enter) => {
      await startAt(0);
      await enter();
      // Soft: what sending does from here is the other half of the report.
      expect.soft(await distanceFromEnd()).toBeLessThanOrEqual(2);

      await sendAndAwaitReply();
      expect(await distanceFromEnd()).toBeLessThanOrEqual(2);
      expect(await jump().count()).toBe(0);
    },
  );

  it("a reader scrolled far up is not moved by typing or sending, and is offered the jump", async () => {
    await startAt(500);
    const before = await scrollTop();
    await typeTallMessage();
    expect(Math.abs((await scrollTop()) - before)).toBeLessThanOrEqual(1);

    await sendAndAwaitReply();
    expect(Math.abs((await scrollTop()) - before)).toBeLessThanOrEqual(1);
    await page.getByRole("button", { name: /new · Jump to latest/ }).waitFor();
  });

  it("a reader scrolled a little up is not moved while the box grows or while typing in a tall one", async () => {
    await startAt(80);
    const before = await scrollTop();
    await typeTallMessage();
    expect(Math.abs((await scrollTop()) - before)).toBeLessThanOrEqual(1);

    await scrollToGap(80);
    const again = await scrollTop();
    await page.keyboard.type(" and more");
    await settle();
    expect(Math.abs((await scrollTop()) - again)).toBeLessThanOrEqual(1);
  });

  it("a reader at the bottom stays there when the window is resized", async () => {
    await startAt(0);
    for (const size of [
      { width: 1440, height: 600 },
      { width: 1100, height: 900 },
    ]) {
      await page.setViewportSize(size);
      await settle();
      expect(await distanceFromEnd()).toBeLessThanOrEqual(2);
    }
  });

  it("a reader at the bottom stays there when a tall message is typed and deleted", async () => {
    await startAt(0);
    await typeTallMessage();
    await clearBox();
    expect(await distanceFromEnd()).toBeLessThanOrEqual(2);
  });

  // A tool group needs a tool call, which this sandbox has none of, so the last
  // row gets more content by hand, as an opened group does.
  it("a row that opens at the bottom stays in place, also when read down and a reply comes", async () => {
    await startAt(0);
    // Real wheel moves, so that the browser's own scroll anchor is a current one.
    await page.mouse.move(700, 300);
    await page.mouse.wheel(0, -20);
    await expect.poll(distanceFromEnd).toBeGreaterThan(10);
    await page.mouse.wheel(0, 200);
    await expect.poll(distanceFromEnd).toBeLessThanOrEqual(2);
    await settle();
    const before = await scrollTop();
    await transcript().evaluate((el) => {
      const more = document.createElement("div");
      more.style.height = "900px";
      el.lastElementChild?.append(more);
    });
    await settle();
    expect(Math.abs((await scrollTop()) - before)).toBeLessThanOrEqual(1);

    await page.mouse.wheel(0, 120);
    await expect.poll(scrollTop).toBeGreaterThan(before + 100);
    await settle();
    const reading = await scrollTop();
    await box().fill("short");
    await sendAndAwaitReply();
    expect(Math.abs((await scrollTop()) - reading)).toBeLessThanOrEqual(1);
    await jump().waitFor();
  });
});
