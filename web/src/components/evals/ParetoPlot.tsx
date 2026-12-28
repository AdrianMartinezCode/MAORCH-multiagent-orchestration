import { type MouseEvent, useState } from "react";
import { pct } from "../../evals.ts";
import type { Dot } from "../../evals-view.ts";
import {
  costTicks,
  LABEL_H,
  placeLabels,
  pluginOf,
  textRect,
  textWidth,
} from "../../evals-view.ts";
import { useWidth } from "../../hooks/useWidth.ts";
import type { Route } from "../../route.ts";

// One viewBox unit is one screen pixel: the plot is as wide as its box, so the
// names keep their size on a phone.
const FALLBACK_WIDTH = 560;
const H = 280;
// The top margin holds a name above a point at 100%.
const M = { top: 26, right: 24, bottom: 44, left: 44 };
const COST_TITLE = "cost per success ($)";

type Props = {
  dots: Dot[];
  /** The team index of each agent, for its series colour. */
  seriesOf: (agent: string) => number;
  nameOf: (agent: string) => string;
  onOpen: (r: Route) => void;
};

/**
 * Cost per success ($, x) against success (%, y): one point per agent with n ≥ 5.
 * A name is drawn where there is room for it; a hovered or focused point always
 * shows its own.
 */
export function ParetoPlot({ dots, seriesOf, nameOf, onOpen }: Props) {
  const [ref, width] = useWidth(FALLBACK_WIDTH);
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const maxCost = Math.max(...dots.map((d) => d.cost), 0.01) * 1.15;
  const PW = width - M.left - M.right;
  const PH = H - M.top - M.bottom;
  const x = (c: number) => (c / maxCost) * PW;
  const y = (r: number) => (1 - r) * PH;
  const rateTicks = [0, 0.5, 1].map((t) => ({ t, text: `${pct(t)}%` }));
  const ticks = costTicks(maxCost).map((c) => ({ c, text: `$${c}` }));
  const labels = placeLabels(
    dots.map((d) => ({ x: x(d.cost), y: y(d.rate), text: nameOf(d.target) })),
    {
      left: -M.left + 4,
      right: PW + M.right - 2,
      top: -M.top + 2,
      bottom: PH + 4,
    },
    [
      ...rateTicks.map((r) => textRect(r.text, -8, y(r.t), "end")),
      ...ticks.map((t) => textRect(t.text, x(t.c), PH + 12, "middle")),
      textRect(COST_TITLE, PW / 2, PH + 30, "middle"),
    ],
  );
  const byCost = (a: Dot, b: Dot) => a.cost - b.cost;
  const line = dots
    .filter((d) => d.frontier)
    .sort(byCost)
    .flatMap((d, i, all) => {
      const prev = all[i - 1];
      return prev
        ? [`${x(d.cost)},${y(prev.rate)}`, `${x(d.cost)},${y(d.rate)}`]
        : [`${x(d.cost)},${y(d.rate)}`];
    });
  const hrefOf = (agent: string) =>
    `/agents/${encodeURIComponent(agent)}?tab=evals`;
  const open = (e: MouseEvent, agent: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    onOpen({ view: "agents", id: agent, query: { tab: "evals" } });
  };
  const active = dots.find((d) => d.target === (hovered ?? focused));
  const tip = () => {
    if (!active) return null;
    const name = nameOf(active.target);
    const w = textWidth(name) + 8;
    const cx = Math.min(
      Math.max(x(active.cost), -M.left + w / 2),
      PW + M.right - w / 2,
    );
    const cy = y(active.rate) - 16;
    return (
      <g className="ev-tip">
        <rect
          x={cx - w / 2}
          y={cy - LABEL_H / 2 - 1}
          width={w}
          height={LABEL_H + 2}
          rx={4}
        />
        <text className="ev-tick" x={cx} y={cy} textAnchor="middle" dy="0.32em">
          {name}
        </text>
      </g>
    );
  };
  return (
    <figure className="ev-chart ev-pareto">
      <div ref={ref} className="ev-chart-box">
        {/* A group, not an image: an image would hide the points inside it. */}
        {/* biome-ignore lint/a11y/useSemanticElements: an SVG cannot hold a fieldset */}
        <svg
          role="group"
          aria-label="Cost per success against success, one point per agent"
          width="100%"
          viewBox={`0 0 ${width} ${H}`}
        >
          <g transform={`translate(${M.left} ${M.top})`}>
            {rateTicks.map(({ t, text }) => (
              <g key={t}>
                <line className="ev-grid" x1={0} x2={PW} y1={y(t)} y2={y(t)} />
                <text
                  className="ev-tick"
                  x={-8}
                  y={y(t)}
                  textAnchor="end"
                  dy="0.32em"
                >
                  {text}
                </text>
              </g>
            ))}
            {ticks.map(({ c, text }) => (
              <g key={c}>
                <line
                  className="ev-grid"
                  x1={x(c)}
                  x2={x(c)}
                  y1={PH}
                  y2={PH + 4}
                />
                <text
                  className="ev-tick"
                  x={x(c)}
                  y={PH + 16}
                  textAnchor="middle"
                >
                  {text}
                </text>
              </g>
            ))}
            <text
              className="ev-tick"
              x={PW / 2}
              y={PH + 34}
              textAnchor="middle"
            >
              {COST_TITLE}
            </text>
            {line.length > 1 && (
              <polyline className="ev-frontier" points={line.join(" ")} />
            )}
            {/* Names first, so a point always wins over a name under the pointer.
                They repeat their point's link, for the mouse only. */}
            {dots.map((d, i) => {
              const at = labels[i];
              return at ? (
                <g key={d.target}>
                  {/* biome-ignore lint/a11y/useAnchorContent: hidden on purpose, the point's link carries the name */}
                  <a
                    href={hrefOf(d.target)}
                    aria-hidden="true"
                    tabIndex={-1}
                    onClick={(e) => open(e, d.target)}
                  >
                    <text
                      className="ev-tick label"
                      x={at.x}
                      y={at.y}
                      textAnchor={at.anchor}
                      dy="0.32em"
                    >
                      {nameOf(d.target)}
                    </text>
                  </a>
                </g>
              ) : null;
            })}
            {/* Left to right: where points crowd, each keeps its left edge in
                sight, and Tab walks them by cost. */}
            {[...dots].sort(byCost).map((d) => {
              const alt = `${nameOf(d.target)}: ${pct(d.rate)}% success, $${d.cost.toFixed(2)} per success`;
              const plugin = pluginOf(d.target) !== null;
              const cls = plugin
                ? "plugin"
                : `s${(seriesOf(d.target) % 4) + 1}`;
              return (
                <a
                  key={d.target}
                  href={hrefOf(d.target)}
                  className={`ev-dot ${cls}`}
                  tabIndex={0}
                  aria-label={alt}
                  onClick={(e) => open(e, d.target)}
                  onPointerEnter={() => setHovered(d.target)}
                  onPointerLeave={() => setHovered(null)}
                  onFocus={() => {
                    setFocused(d.target);
                    setHovered(null);
                  }}
                  onBlur={() => setFocused(null)}
                >
                  <circle cx={x(d.cost)} cy={y(d.rate)} r={5} />
                  <title>{alt}</title>
                </a>
              );
            })}
            {tip()}
          </g>
        </svg>
      </div>
      <figcaption className="ev-empty">
        One point per agent, n ≥ 5. Dashed line: best trade-off.
      </figcaption>
    </figure>
  );
}
