// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ParetoPlot } from "../src/components/evals/ParetoPlot.tsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Agent = [name: string, cost: number, rate: number];
const DENSE: Agent[] = [
  ["eval-labeller", 0.05, 1],
  ["eval-judge", 0.1, 1],
  ["verifier", 0.2, 1],
  ["scout", 0.35, 1],
  ["architect", 0.6, 0.98],
  ["reviewer", 0.75, 0.97],
  ["ui-designer", 1.1, 1],
  ["ux-evaluator", 1.3, 0.96],
  ["planner", 1.5, 1],
  ["debugger", 1.8, 0.97],
  ["builder", 2.6, 0.9],
  ["lead", 4.2, 0.85],
  ["bughunt-lead", 6.5, 0.7],
  ["ml-engineer", 8, 0.6],
];
const SPARSE: Agent[] = [
  ["builder", 0.85, 0.8],
  ["scout", 0.36, 0.83],
  ["Mixer", 0.6, 0.83],
  ["lead", 0.91, 0.875],
  ["architect", 0.4, 1],
  ["reviewer", 0.45, 0.86],
  ["researcher", 0.2, 1],
];

/** Render the plot in a box that measures `width` pixels. */
const plot = (agents: Agent[], width: number) => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(
        readonly cb: (entries: { contentRect: { width: number } }[]) => void,
      ) {}
      observe() {
        this.cb([{ contentRect: { width } }]);
      }
      unobserve() {}
      disconnect() {}
    },
  );
  return render(
    <ParetoPlot
      dots={agents.map(([target, cost, rate]) => ({
        target,
        cost,
        rate,
        frontier: false,
      }))}
      seriesOf={() => 0}
      nameOf={(a) => a}
      onOpen={vi.fn()}
    />,
  );
};

type Box = { what: string; l: number; r: number; t: number; b: number };
const num = (el: Element, attr: string) => Number(el.getAttribute(attr));
/** The box a text covers, `charWidth` per character, centred on y or above it. */
const textBox = (
  el: Element,
  charWidth: number,
  height: number,
  centred = true,
): Box => {
  const what = el.textContent ?? "";
  const w = what.length * charWidth;
  const anchor = el.getAttribute("text-anchor") ?? "start";
  const x = num(el, "x");
  const l = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
  const t = num(el, "y") - (centred ? height / 2 : height);
  return { what, l, r: l + w, t, b: t + height };
};
const hits = (a: Box, b: Box) =>
  a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

/** The chart edges, in the coordinates of the translated plot group. */
const chartBounds = (c: HTMLElement, width: number) => {
  const found = [...c.querySelectorAll("svg g[transform]")]
    .map((g) =>
      /^translate\(([\d.]+)[ ,]+([\d.]+)\)$/.exec(
        g.getAttribute("transform") ?? "",
      ),
    )
    .find((m) => m !== null);
  const L = Number(found?.[1]);
  const T = Number(found?.[2]);
  return { l: -L, r: width - L, t: -T, b: 280 - T };
};
const expectInside = (box: Box, c: HTMLElement, width: number) => {
  const chart = chartBounds(c, width);
  expect(box.l, `${box.what} left`).toBeGreaterThanOrEqual(chart.l);
  expect(box.r, `${box.what} right`).toBeLessThanOrEqual(chart.r);
  expect(box.t, `${box.what} top`).toBeGreaterThanOrEqual(chart.t);
  expect(box.b, `${box.what} bottom`).toBeLessThanOrEqual(chart.b);
};

const names = (c: HTMLElement) => [...c.querySelectorAll("svg text.label")];

/** No name covers another name, a point or an axis label, or leaves the chart. */
const expectCleanNames = (c: HTMLElement, width: number) => {
  const labels = names(c).map((el) => textBox(el, 6.8, 13));
  const points = [...c.querySelectorAll("a.ev-dot circle")].map((el) => {
    const x = num(el, "cx");
    const y = num(el, "cy");
    const what = el.closest("a")?.getAttribute("aria-label") ?? "";
    return { what, l: x - 5, r: x + 5, t: y - 5, b: y + 5 };
  });
  const axis = [...c.querySelectorAll("svg text.ev-tick:not(.label)")]
    .filter((el) => !el.closest(".ev-tip"))
    .map((el) => textBox(el, 6, 10, el.getAttribute("dy") === "0.32em"));
  const clashes: string[] = [];
  labels.forEach((a, i) => {
    for (const b of [...labels.slice(i + 1), ...points, ...axis])
      if (hits(a, b)) clashes.push(`${a.what} x ${b.what}`);
  });
  expect(clashes).toEqual([]);
  for (const box of labels) expectInside(box, c, width);
};

const viewBox = (c: HTMLElement) =>
  c.querySelector("svg")?.getAttribute("viewBox");

describe("ParetoPlot names", () => {
  it.each([560, 332])(
    "draws a dense cluster without overlapping names at width %i",
    (width) => {
      const { container } = plot(DENSE, width);
      expect(viewBox(container)).toBe(`0 0 ${width} 280`);
      expect(container.querySelectorAll("a.ev-dot circle")).toHaveLength(14);
      expectCleanNames(container, width);
      expect(names(container).length).toBeGreaterThan(0);
      if (width === 332) expect(names(container).length).toBeLessThan(14);
    },
  );

  it.each([560, 332])(
    "draws every name of a sparse plot at width %i",
    (width) => {
      const { container } = plot(SPARSE, width);
      expect(viewBox(container)).toBe(`0 0 ${width} 280`);
      expect(
        names(container)
          .map((t) => t.textContent)
          .sort(),
      ).toEqual(SPARSE.map(([name]) => name).sort());
      expectCleanNames(container, width);
    },
  );
});

describe("ParetoPlot points", () => {
  const pointOf = (c: HTMLElement, [name, cost, rate]: Agent) =>
    c.querySelector(
      `a.ev-dot[aria-label="${name}: ${Math.round(rate * 100)}% success, $${cost.toFixed(2)} per success"]`,
    ) as Element;

  it("exposes every point by name, outside any role=img", () => {
    const { container } = plot(DENSE, 332);
    for (const agent of DENSE) {
      const a = pointOf(container, agent);
      expect(a, agent[0]).not.toBeNull();
      expect(a.getAttribute("tabindex")).toBe("0");
      const image = a.closest('[role="img"]');
      expect(image?.tagName, `${agent[0]} sits in an image`).toBeUndefined();
    }
  });

  it.each([
    ["focus", fireEvent.focus, fireEvent.blur],
    ["pointer", fireEvent.pointerEnter, fireEvent.pointerLeave],
  ])("shows the name of a point on %s, inside the chart", (_, on, off) => {
    const { container } = plot(DENSE, 332);
    // Some names do not fit here, so the loop covers points with none drawn.
    expect(names(container).length).toBeLessThan(DENSE.length);
    for (const agent of DENSE) {
      const a = pointOf(container, agent);
      expect(container.querySelector(".ev-tip")).toBeNull();
      on(a);
      const text = [...container.querySelectorAll(".ev-tip text")].find(
        (t) => t.textContent === agent[0],
      );
      expect(text, `tip of ${agent[0]}`).toBeDefined();
      expectInside(textBox(text as Element, 6.8, 13), container, 332);
      off(a);
      expect(container.querySelector(".ev-tip")).toBeNull();
    }
  });
});
