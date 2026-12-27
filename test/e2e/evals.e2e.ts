/// <reference lib="dom" />
// The page.evaluate callbacks below run in the browser, so they use DOM types.
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// The evals page and the agent drawer's Evals tab (ADR 0162) in a real browser,
// where jsdom has no layout: the sub-tab row, the heat table, the Pareto plot and
// the weekly chart. Screenshots go to data/browser/ for a human to look at.

const SHOTS = "data/browser";
const PORT = 17798;
const TSX = join("node_modules", ".bin", "tsx");
let root: string;
let url: string;
let server: ChildProcess;
let browser: Browser;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  root = mkdtempSync(join(tmpdir(), "e2e-evals-"));
  const db = join(root, "agents.db");
  const urlFile = join(root, "url");
  execFileSync(TSX, ["scripts/seed-demo.ts", db]);
  server = spawn(
    TSX,
    [
      "src/cli.ts",
      "serve",
      "--port",
      String(PORT),
      "--db",
      db,
      "--url-file",
      urlFile,
      "--memory",
      join(root, "memory"),
    ],
    { stdio: "ignore" },
  );
  for (let i = 0; i < 100 && !existsSync(urlFile); i++) await wait(100);
  url = readFileSync(urlFile, "utf8").trim();
  browser = await chromium.launch();
}, 60_000);

afterAll(async () => {
  await browser?.close();
  server?.kill();
  rmSync(root, { recursive: true, force: true });
});

/** Opens the page at `path` (the token is taken at the root first). */
async function open(path: string, width: number): Promise<Page> {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  page.setDefaultTimeout(10_000);
  await page.goto(url);
  await page.locator(".thread-item").first().waitFor();
  await page.evaluate(
    `history.pushState(null, "", ${JSON.stringify(path)});
     dispatchEvent(new PopStateEvent("popstate"));`,
  );
  return page;
}

const box = (page: Page, selector: string) =>
  page.locator(selector).first().boundingBox();

describe("/evals", () => {
  for (const [label, width] of [
    ["1440", 1440],
    ["390", 390],
  ] as const) {
    it(`shows the sub-tab row whole and under nothing (${label})`, async () => {
      for (const [name, path] of [
        ["overview", "/evals"],
        ["trends", "/evals/trends"],
      ] as const) {
        const page = await open(path, width);
        await page.locator(".ev-subtabs").waitFor();
        await page.locator(".ev-tile, .ev-card").first().waitFor();
        const tabs = await box(page, ".ev-subtabs");
        const tab = await box(page, ".ev-subtabs .tab");
        expect(tabs?.height ?? 0, `${name} row`).toBeGreaterThanOrEqual(30);
        expect(tab?.height ?? 0, `${name} tab`).toBeGreaterThanOrEqual(24);
        // Nothing paints over the row: the element under its centre is a tab.
        const hit = await page.evaluate(
          ({ x, y }) =>
            document.elementFromPoint(x, y)?.closest(".ev-subtabs") !== null,
          {
            x: (tab?.x ?? 0) + 6,
            y: (tab?.y ?? 0) + (tab?.height ?? 0) - 3,
          },
        );
        expect(hit, `${name} bottom of a tab is not covered`).toBe(true);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        if (width < 500) {
          const scrolls = await page.evaluate(() => {
            const el = document.querySelector(".ev-subtabs") as HTMLElement;
            return el.scrollWidth > el.clientWidth;
          });
          expect(scrolls, "the row scrolls sideways").toBe(true);
        }
        await page.screenshot({
          path: `${SHOTS}/e2e-evals-${name}-${label}.png`,
        });
        await page.close();
      }
    });
  }

  for (const width of [1440, 390]) {
    it(`draws the Pareto names clear of everything and names every point (${width})`, async () => {
      const page = await open("/evals", width);
      const points = page.locator(".ev-pareto a.ev-dot");
      await points.first().waitFor();
      await page.locator(".ev-pareto svg").scrollIntoViewIfNeeded();
      // The plot is as wide as its box once it has measured it.
      await expect
        .poll(() =>
          page.evaluate(() => {
            const svg = document.querySelector(".ev-pareto svg");
            const drawn = svg?.getBoundingClientRect().width ?? 0;
            const units = Number(svg?.getAttribute("viewBox")?.split(" ")[2]);
            return Math.abs(drawn - units);
          }),
        )
        .toBeLessThan(1);
      const drawn = await page.evaluate(() => {
        const svg = document.querySelector(".ev-pareto svg") as Element;
        const boxes = (sel: string) =>
          [...svg.querySelectorAll(sel)].map((e) => ({
            what: e.textContent || e.closest("a")?.getAttribute("aria-label"),
            r: e.getBoundingClientRect(),
          }));
        const names = boxes("text.label");
        const others = [
          ...boxes("a.ev-dot circle"),
          ...boxes("text.ev-tick:not(.label)"),
        ];
        const frame = svg.getBoundingClientRect();
        const clashes: string[] = [];
        names.forEach((a, i) => {
          for (const b of [...names.slice(i + 1), ...others])
            if (
              a.r.left < b.r.right &&
              b.r.left < a.r.right &&
              a.r.top < b.r.bottom &&
              b.r.top < a.r.bottom
            )
              clashes.push(`${a.what} x ${b.what}`);
          if (a.r.left < frame.left || a.r.right > frame.right)
            clashes.push(`${a.what} is cut off`);
        });
        return {
          clashes,
          names: names.length,
          lowest: Math.min(...names.map((n) => n.r.height)),
          ticks: boxes("text.ev-tick:not(.label)").map((t) => t.what),
          aria: [...svg.querySelectorAll("a.ev-dot")].map((a) => ({
            label: a.getAttribute("aria-label") ?? "",
            inImage: a.closest('[role="img"]') !== null,
          })),
        };
      });
      expect(drawn.clashes).toEqual([]);
      expect(drawn.names).toBeGreaterThan(0);
      expect(drawn.lowest).toBeGreaterThanOrEqual(11);
      expect(
        drawn.ticks.filter((t) => /^\$\d/.test(t ?? "")).length,
      ).toBeGreaterThan(1);
      expect(drawn.aria.length).toBeGreaterThanOrEqual(14);
      for (const a of drawn.aria) {
        expect(a.label).toMatch(/: \d+% success, \$[\d.]+ per success$/);
        expect(a.inImage).toBe(false);
      }
      await page.screenshot({ path: `${SHOTS}/e2e-evals-pareto-${width}.png` });

      // A spot of each point that is on screen: the pointer there names it.
      // In the order of the page, which is the order of Tab.
      const spots = await page.evaluate(() =>
        [...document.querySelectorAll(".ev-pareto a.ev-dot circle")].map(
          (c) => {
            const r = c.getBoundingClientRect();
            const mid = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
            let spot: { x: number; y: number } | null = null;
            const covering: string[] = [];
            for (let x = r.left + 0.5; x < r.right; x += 0.5)
              for (let y = r.top + 0.5; y < r.bottom; y += 0.5) {
                if (Math.hypot(x - mid.x, y - mid.y) > r.width / 2 - 0.5)
                  continue;
                const top = document.elementFromPoint(x, y);
                if (top === c) spot ??= { x, y };
                else if (top?.tagName !== "circle")
                  covering.push(top?.tagName ?? "nothing");
              }
            return {
              name:
                c.closest("a")?.getAttribute("aria-label")?.split(":")[0] ?? "",
              spot,
              covering,
            };
          },
        ),
      );
      const tip = page.locator(".ev-pareto .ev-tip text");
      for (const s of spots) {
        expect(s.covering, `only points over ${s.name}`).toEqual([]);
        expect(s.spot, `${s.name} shows`).not.toBeNull();
        await page.mouse.move(s.spot?.x ?? 0, s.spot?.y ?? 0);
        await expect.poll(() => tip.textContent()).toBe(s.name);
      }
      await page.mouse.move(0, 0);

      // Tabbing from point to point shows each name, inside the chart.
      await points.first().focus();
      for (const [i, s] of spots.entries()) {
        if (i > 0) await page.keyboard.press("Tab");
        await expect.poll(() => tip.textContent()).toBe(s.name);
        const inside = await page.evaluate(() => {
          const frame = document
            .querySelector(".ev-pareto svg")
            ?.getBoundingClientRect() as DOMRect;
          const r = document
            .querySelector(".ev-pareto .ev-tip rect")
            ?.getBoundingClientRect() as DOMRect;
          return (
            r.left >= frame.left &&
            r.right <= frame.right &&
            r.top >= frame.top &&
            r.bottom <= frame.bottom
          );
        });
        expect(inside, `${s.name} inside`).toBe(true);
      }
      await page.screenshot({
        path: `${SHOTS}/e2e-evals-pareto-focus-${width}.png`,
      });
      await page.keyboard.press("Enter");
      await page.getByRole("dialog").waitFor();
      await page.close();
    });

    it(`keeps report text, reporter and status apart (${width})`, async () => {
      for (const long of [false, true]) {
        for (const path of [
          "/agents/builder?tab=evals",
          "/agents/scout?tab=evals",
          "/teams/dev?tab=evals",
          "/evals/reports",
        ]) {
          const page = await open("/", width);
          if (long)
            await page.route("**/api/evals/reports*", async (route) => {
              const res = await route.fetch();
              const body = await res.json();
              for (const r of body.reports) {
                r.what = "a long report ".repeat(22).slice(0, 300);
                r.reporter = "external:claude-code";
              }
              await route.fulfill({ response: res, json: body });
            });
          await page.evaluate(
            `history.pushState(null, "", ${JSON.stringify(path)});
             dispatchEvent(new PopStateEvent("popstate"));`,
          );
          await page.locator(".ev-rep-head").first().waitFor();
          const rows = await page.evaluate(() =>
            [...document.querySelectorAll(".ev-rep-head")].map((head) => {
              const of = (sel: string) =>
                head.querySelector(sel)?.getBoundingClientRect() as DOMRect;
              const meet = (a: DOMRect, b: DOMRect) =>
                a.left < b.right &&
                b.left < a.right &&
                a.top < b.bottom &&
                b.top < a.bottom;
              const by = head.querySelector(".ev-rep-by") as HTMLElement;
              return {
                text: meet(of(".ev-rep-what"), of(".ev-rep-by")),
                status: meet(of(".ev-rep-status"), of(".ev-rep-by")),
                cut: by.scrollWidth > by.clientWidth + 1,
                target: head.querySelector(".ev-rep-target") !== null,
              };
            }),
          );
          const where = `${path} ${long ? "long" : "seeded"}`;
          for (const row of rows)
            expect(row, where).toEqual({
              text: false,
              status: false,
              cut: false,
              target: path === "/evals/reports",
            });
          await page.screenshot({
            path: `${SHOTS}/e2e-evals-rows-${path.split(/[/?]/)[2]}-${long ? "long-" : ""}${width}.png`,
          });
          await page.unrouteAll({ behavior: "ignoreErrors" });
          await page.close();
        }
      }
      // Eight pages, so more time than one test usually gets.
    }, 120_000);
  }

  it("opens an agent from a click anywhere in its heat-table row", async () => {
    const page = await open("/evals/table", 1440);
    const row = page
      .locator(".ev-heat tbody tr", { hasText: "Builder" })
      .first();
    await row.locator("td").nth(2).click();
    await page.getByRole("dialog", { name: "Agent builder" }).waitFor();
    expect(page.url()).toContain("/agents/builder");
    await page.close();
  });

  it("tints the team name cell apart from an agent's, in light and dark", async () => {
    for (const scheme of ["light", "dark"] as const) {
      const page = await open("/evals/table", 1440);
      await page.emulateMedia({ colorScheme: scheme });
      await page.locator(".ev-team-row").first().waitFor();
      const bg = await page.evaluate(() => {
        const of = (el: Element | null) =>
          el ? getComputedStyle(el).backgroundColor : "";
        return {
          team: of(document.querySelector(".ev-team-row th")),
          agent: of(
            document.querySelector(".ev-heat tbody tr:not(.ev-team-row) th"),
          ),
        };
      });
      expect(bg.team, scheme).not.toBe(bg.agent);
      await page.screenshot({
        path: `${SHOTS}/e2e-evals-table-${scheme}.png`,
      });
      await page.close();
    }
  });
});

describe("runs", () => {
  for (const [label, width] of [
    ["1440", 1440],
    ["390", 390],
  ] as const) {
    it(`lists runs and opens a run's grid without a page scroll (${label})`, async () => {
      const page = await open("/evals/runs", width);
      await page.locator("table.ev-runs tbody tr").first().waitFor();
      // Two suites of builder, one of reviewer, and the held-out run of Labels.
      expect(await page.locator("table.ev-runs tbody tr").count()).toBe(4);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({ path: `${SHOTS}/e2e-evals-runs-${label}.png` });
      await page.getByRole("link", { name: "Builder" }).first().click();
      await page.locator("table.ev-run-grid").waitFor();
      await page.locator(".ev-run-tiles .ev-tile").first().waitFor();
      // Every tile and cell has a real height: a grid row cannot collapse.
      const sizes = await page.evaluate(() => ({
        tiles: [...document.querySelectorAll(".ev-run-tiles .ev-tile")].map(
          (t) => t.getBoundingClientRect().height,
        ),
        cells: [...document.querySelectorAll("button.ev-trial")].map(
          (b) => b.getBoundingClientRect().height,
        ),
        wide: document.documentElement.scrollWidth,
      }));
      expect(sizes.tiles.length).toBe(4);
      expect(Math.min(...sizes.tiles)).toBeGreaterThanOrEqual(60);
      expect(sizes.cells.length).toBe(6);
      expect(Math.min(...sizes.cells)).toBeGreaterThanOrEqual(28);
      expect(sizes.wide).toBeLessThanOrEqual(width);
      // A cell opens its checks, and the keyboard reaches it.
      await page.locator("button.ev-trial.fail").first().focus();
      await page.keyboard.press("Enter");
      await page.locator(".ev-run-panel").waitFor();
      expect(await page.locator(".ev-run-panel").textContent()).toContain(
        "pnpm test exited 1",
      );
      await page.screenshot({ path: `${SHOTS}/e2e-evals-run-${label}.png` });
      await page.close();
    });
  }
});

describe("reports", () => {
  for (const [label, width] of [
    ["1440", 1440],
    ["390", 390],
  ] as const) {
    it(`shows the empty reports and proposals, and the overview's review card (${label})`, async () => {
      const page = await open("/evals/reports", width);
      await page.getByText("No reviews yet.").waitFor();
      await page.getByText("No proposals yet.").waitFor();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `${SHOTS}/e2e-evals-reports-${label}.png`,
      });
      await page.close();
      const over = await open("/evals", width);
      await over.getByRole("region", { name: "Latest review" }).waitFor();
      await over.getByText("No labelled failures yet.").waitFor();
      expect(
        await over.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await over.close();
    });
  }
});

describe("labels and calibration", () => {
  for (const [label, width] of [
    ["1440", 1440],
    ["390", 390],
  ] as const) {
    it(`shows an item in every state, what needs the human first (${label})`, async () => {
      const page = await open("/evals/labels", width);
      await page.locator(".ev-nitem").first().waitFor();
      const first = page.locator(".ev-nitem").first();
      const headings = await page
        .locator(".ev-lb-section h4")
        .allTextContents();
      expect(headings.map((h) => h.split(" ")[0])).toEqual([
        "Needs",
        "Failed",
        "Working",
        "Queued",
        "Labelled",
      ]);
      const body = (await page.locator(".ev-labels-view").textContent()) ?? "";
      for (const words of [
        "Agent unsure",
        "Held out",
        "Why unsure · 3 pieces of evidence",
        "by eval-labeller",
        "by you · replaced eval-labeller's fail",
        "Judge said pass",
      ]) {
        expect(body).toContain(words);
      }
      // Under All only the first five of the queued and the labelled.
      expect(await page.locator(".ev-lrow.queued").count()).toBe(5);
      expect(await page.locator(".ev-lrow.labelled").count()).toBe(5);
      await page.screenshot({
        path: `${SHOTS}/e2e-evals-labels-all-${label}.png`,
        fullPage: true,
      });
      // One calibrated judge and one that is not yet.
      expect(await page.locator(".ev-calibration .ev-chip.ok").count()).toBe(1);
      expect(
        await page.locator(".ev-calibration .ev-chip.dashed").count(),
      ).toBe(1);
      // An open "Why" on a row fits too.
      await page.locator(".ev-lrow .ev-why summary").first().click();
      const m = await page.evaluate(() => {
        const q = document.querySelector(".ev-nitem") as HTMLElement;
        const actions = q.querySelector(".ev-qitem-actions") as HTMLElement;
        const body = q.querySelector(".ev-sides") as HTMLElement;
        return {
          wide: document.documentElement.scrollWidth,
          qh: q.getBoundingClientRect().height,
          // The actions sit under the judge's reasoning, never beside or over it.
          under:
            actions.getBoundingClientRect().top >=
            body.getBoundingClientRect().bottom - 1,
          rows: [...document.querySelectorAll(".ev-lrow")].map(
            (l) => l.getBoundingClientRect().height,
          ),
          filterLines: new Set(
            [...document.querySelectorAll(".ev-state")].map((s) =>
              Math.round(s.getBoundingClientRect().top),
            ),
          ).size,
        };
      });
      expect(m.wide).toBeLessThanOrEqual(width);
      expect(m.qh).toBeGreaterThanOrEqual(64);
      expect(m.under).toBe(true);
      expect(Math.min(...m.rows)).toBeGreaterThanOrEqual(56);
      expect(m.filterLines).toBe(width === 390 ? 2 : 1);
      // P labels the focused item and focus moves to the next one.
      await first.focus();
      await page.keyboard.press("p");
      expect(await first.textContent()).toContain("Labelled by you");
      expect(await first.getByRole("button", { name: "Undo" }).count()).toBe(1);
      expect(
        await page.evaluate(
          () => document.activeElement?.getAttribute("data-key") ?? "",
        ),
      ).not.toBe("");
      await page.screenshot({ path: `${SHOTS}/e2e-evals-labels-${label}.png` });
      // Undone, so the tests after this one still have the item.
      await first.getByRole("button", { name: "Undo" }).click();
      await page.close();
    });
  }

  it("shows scout's judge tile dashed, grey and with a ~ in the drawer", async () => {
    const page = await open("/agents/scout?tab=evals", 1440);
    await page.locator(".ev-tile.uncalibrated").first().waitFor();
    const tile = await page.evaluate(() => {
      const t = document.querySelector(".ev-tile.uncalibrated") as HTMLElement;
      const v = t.querySelector(".ev-tile-value") as HTMLElement;
      return {
        border: getComputedStyle(t).borderTopStyle,
        value: v.textContent,
        colour: getComputedStyle(v).color,
        ink: getComputedStyle(document.body).color,
        chip: t.querySelector(".ev-chip.dashed")?.textContent,
        link: t.querySelector("a")?.getAttribute("href"),
      };
    });
    expect(tile.border).toBe("dashed");
    expect(tile.value?.startsWith("~")).toBe(true);
    expect(tile.colour).not.toBe(tile.ink);
    expect(tile.chip).toBe("uncalibrated");
    expect(tile.link).toBe("/evals/labels?rubric=covers-request");
    await page.close();
  });

  it("counts the queue in the nav", async () => {
    const page = await open("/evals", 1440);
    await page
      .getByText(/\d+ to label/)
      .first()
      .waitFor();
    await page.close();
  });
});

// vitest's expect.poll gives up after 1 s by default; a loaded server needs more.
const SLOW = { timeout: 10_000 };

/** The nav's "N to label": on a phone the nav lives in the menu drawer. */
async function navCount(page: Page): Promise<number> {
  const menu = page.getByRole("button", { name: "Menu" });
  const phone = (await menu.count()) > 0;
  if (phone) await menu.click();
  const text = await page.locator("#nav-count-evals").textContent();
  if (phone) await page.keyboard.press("Escape");
  return Number(/\d+/.exec(text ?? "")?.[0] ?? 0);
}

/** Goes to a section by the nav (the menu drawer on a phone). */
async function goNav(page: Page, name: string): Promise<void> {
  const menu = page.getByRole("button", { name: "Menu" });
  if ((await menu.count()) > 0) await menu.click();
  await page
    .getByRole("navigation", { name: "Sections" })
    .getByRole("link", { name })
    .click();
}

const queueKeys = (page: Page): Promise<string[]> =>
  page.evaluate(async () => {
    const res = await fetch("/api/evals/labelling?state=queued&limit=200");
    const view = (await res.json()) as {
      items: { taskId: string; rubric: string }[];
    };
    return view.items.map((i) => `${i.taskId}:${i.rubric}`);
  });

describe("label fixes", () => {
  for (const [label, width] of [
    ["1440", 1440],
    ["390", 390],
  ] as const) {
    it(`sends a label made just before a reload (${label})`, async () => {
      const page = await open("/evals/labels", width);
      await page.locator(".ev-lrow.queued").first().waitFor();
      const key = (await page
        .locator(".ev-lrow.queued")
        .nth(1)
        .getAttribute("data-key")) as string;
      const item = page.locator(`[data-key="${key}"]`);
      expect(await queueKeys(page)).toContain(key);
      await item.focus();
      await page.keyboard.press("f");
      expect(await item.textContent()).toContain("Labelled by you");
      // Well inside the 10 s Undo window: the reload must still send it.
      await page.reload();
      await page.locator(".ev-lrow.queued").first().waitFor();
      await expect.poll(() => queueKeys(page), SLOW).not.toContain(key);
      expect(
        await page.locator(`.ev-lrow.queued[data-key="${key}"]`).count(),
      ).toBe(0);
      await page.close();
    });

    it(`follows the queue in the nav after a label, after it is sent and after a view change (${label})`, async () => {
      const page = await open("/evals/labels", width);
      const posts: string[] = [];
      page.on("request", (r) => {
        if (r.method() === "POST" && r.url().endsWith("/api/evals/labels"))
          posts.push(r.postData() ?? "");
      });
      await page.locator(".ev-nitem").first().waitFor();
      await expect.poll(() => navCount(page), SLOW).toBeGreaterThan(0);
      const start = await navCount(page);
      // The nav follows at once, before the label is sent.
      await page.locator(".ev-nitem").first().focus();
      await page.keyboard.press("p");
      await expect.poll(() => navCount(page), SLOW).toBe(start - 1);
      expect(posts).toHaveLength(0);
      // Sent after 10 s: the nav keeps the count.
      await expect.poll(() => posts.length, { timeout: 15_000 }).toBe(1);
      await wait(500);
      expect(await navCount(page)).toBe(start - 1);
      // A queued item does not count. Sent on the way out of the view.
      await page.locator(".ev-lrow.queued").first().focus();
      await page.keyboard.press("f");
      await goNav(page, "Tasks");
      await expect.poll(() => posts.length, SLOW).toBe(2);
      await expect.poll(() => navCount(page), SLOW).toBe(start - 1);
      await page.screenshot({ path: `${SHOTS}/e2e-evals-nav-${label}.png` });
      await page.close();
    });

    it(`gives Pass and Fail the same weight, neither filled as primary (${label})`, async () => {
      const page = await open("/evals/labels", width);
      await page.locator(".ev-nitem").first().waitFor();
      const look = await page.evaluate(() => {
        const q = document.querySelector(".ev-nitem") as HTMLElement;
        const of = (name: string) => {
          const b = [...q.querySelectorAll("button")].find((x) =>
            x.textContent?.startsWith(name),
          ) as HTMLElement;
          const s = getComputedStyle(b);
          return [s.backgroundColor, s.color, s.borderTopColor, s.fontWeight];
        };
        return { pass: of("Pass"), fail: of("Fail"), skip: of("Skip") };
      });
      expect(look.pass).toEqual(look.fail);
      expect(look.pass).toEqual(look.skip);
      await page.screenshot({
        path: `${SHOTS}/e2e-evals-label-buttons-${label}.png`,
      });
      await page.close();
    });
  }
});

describe("runs fixes", () => {
  for (const [label, width] of [
    ["1440", 1440],
    ["390", 390],
  ] as const) {
    it(`reads pass^k the same in the drawer, the list and the run page (${label})`, async () => {
      // run-demo-1: 1 of 2 cases pass every trial, under the minimum of 5.
      const drawer = await open("/agents/builder?tab=evals", width);
      const cell = drawer.locator("table.ev-suites tbody tr").first();
      await cell.waitFor();
      const dText = (await cell.locator("td").nth(1).textContent()) ?? "";
      expect(dText).toContain("1 of 2");
      expect(dText).not.toContain("%");
      await drawer.close();

      const list = await open("/evals/runs", width);
      const row = list.locator("table.ev-runs tbody tr", {
        hasText: "run-demo-1",
      });
      await row.waitFor();
      const lText = (await row.locator("td").nth(2).textContent()) ?? "";
      expect(lText).toContain("1 of 2");
      expect(lText).not.toContain("%");
      await list.close();

      const run = await open("/evals/runs/run-demo-1", width);
      const tile = run.getByRole("region", { name: "pass^3" });
      await tile.waitFor();
      const tText = (await tile.textContent()) ?? "";
      expect(tText).toContain("1 of 2");
      expect(tText).toContain("too few for a rate");
      expect(tText).not.toContain("%");
      await run.close();
    });

    it(`opens a run from a click anywhere in its row, with one tab stop (${label})`, async () => {
      const page = await open("/evals/runs", width);
      const rows = page.locator("table.ev-runs tbody tr");
      await rows.first().waitFor();
      for (let i = 0; i < (await rows.count()); i++) {
        expect(
          await rows.nth(i).locator("a, button, [tabindex]").count(),
          `row ${i} tab stops`,
        ).toBe(1);
      }
      const id = await rows.first().locator(".ev-run-id").textContent();
      // The cost cell has no link in it.
      await rows.first().locator("td.num").last().click();
      await page.locator("table.ev-run-grid").waitFor();
      expect(page.url()).toContain(`/evals/runs/${id}`);
      await page.close();
    });

    it(`shows the target filter of All runs as a chip that clears it (${label})`, async () => {
      const page = await open("/agents/builder?tab=evals", width);
      await page.getByRole("link", { name: "All runs ›" }).click();
      await page.locator("table.ev-runs tbody tr").first().waitFor();
      expect(page.url()).toContain("target=builder");
      await page.getByText("Target: Builder").waitFor();
      expect(await page.locator("table.ev-runs tbody tr").count()).toBe(2);
      const m = await page.evaluate(() => ({
        wide: document.documentElement.scrollWidth,
        x: document.querySelector(".ev-filter button")?.getBoundingClientRect()
          .height,
      }));
      expect(m.wide).toBeLessThanOrEqual(width);
      expect(m.x ?? 0).toBeGreaterThanOrEqual(24);
      await page.screenshot({ path: `${SHOTS}/e2e-evals-filter-${label}.png` });
      await page.getByRole("button", { name: "Clear target filter" }).click();
      await expect
        .poll(() => page.locator("table.ev-runs tbody tr").count(), SLOW)
        .toBe(4);
      expect(page.url()).not.toContain("target=");
      expect(await page.getByText("Target: Builder").count()).toBe(0);
      await page.close();
    });

    it(`sets the run id in the mono font and pads the first column (${label})`, async () => {
      const page = await open("/evals/runs", width);
      await page.locator("table.ev-runs tbody tr").first().waitFor();
      const look = await page.evaluate(() => {
        const id = document.querySelector(".ev-runs .ev-run-id") as HTMLElement;
        const pad = (sel: string) =>
          getComputedStyle(document.querySelector(sel) as HTMLElement)
            .paddingLeft;
        return {
          family: getComputedStyle(id).fontFamily,
          runs: pad("table.ev-runs tbody th"),
          head: pad("table.ev-runs thead th"),
        };
      });
      expect(look.family).toMatch(/mono|menlo/i);
      expect(look.runs).toBe(look.head);
      await page.locator("table.ev-runs tbody a").first().click();
      await page.locator("table.ev-run-grid").waitFor();
      const grid = await page.evaluate(() => ({
        body: getComputedStyle(
          document.querySelector("table.ev-run-grid tbody th") as HTMLElement,
        ).paddingLeft,
        head: getComputedStyle(
          document.querySelector("table.ev-run-grid thead th") as HTMLElement,
        ).paddingLeft,
      }));
      expect(grid.body).toBe(grid.head);
      await page.close();
    });
  }
});

describe("the agent drawer's Evals tab", () => {
  for (const [label, width] of [
    ["1440", 1440],
    ["390", 390],
  ] as const) {
    it(`keeps the version labels apart and the last tick whole (${label})`, async () => {
      const page = await open("/agents/reviewer?tab=evals", width);
      await page.locator(".ev-chart svg").first().waitFor();
      const r = await page.evaluate(() => {
        const svg = document.querySelector(".ev-chart svg") as SVGElement;
        const edge = svg.getBoundingClientRect().right;
        const hits = (a: DOMRect, b: DOMRect) =>
          a.left < b.right &&
          b.left < a.right &&
          a.top < b.bottom &&
          b.top < a.bottom;
        const shas = [...svg.querySelectorAll("text.mono")].map((t) =>
          t.getBoundingClientRect(),
        );
        let overlaps = 0;
        shas.forEach((a, i) => {
          shas.forEach((b, j) => {
            if (i < j && hits(a, b)) overlaps++;
          });
        });
        const ticks = [...svg.querySelectorAll("text.ev-tick")]
          .filter((t) => !t.classList.contains("mono"))
          .map((t) => t.getBoundingClientRect());
        return {
          overlaps,
          shas: shas.length,
          markers: svg.querySelectorAll("line.ev-version").length,
          maxRight: Math.max(
            ...ticks.map((t) => t.right),
            ...shas.map((s) => s.right),
          ),
          edge,
        };
      });
      expect(r.overlaps).toBe(0);
      expect(r.maxRight).toBeLessThanOrEqual(r.edge);
      await page.screenshot({ path: `${SHOTS}/e2e-evals-drawer-${label}.png` });
      await page.close();
    });
  }
});
