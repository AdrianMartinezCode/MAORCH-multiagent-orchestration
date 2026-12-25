// Scorecards over HTTP (ADR 0162 §2): one target's, or every agent's and team's.
import { setImmediate } from "node:timers/promises";
import type { Hono } from "hono";
import type { TaskServiceDeps } from "../../../core/app/task-service.ts";
import { labellingView } from "../app/labelling.ts";
import {
  calibrationRows,
  LabelError,
  labelCount,
  labelQueue,
  recordLabel,
} from "../app/labels.ts";
import { openReport, parseReport, reportView } from "../app/reports.ts";
import { runsReader } from "../app/service.ts";
import { sharedRuns } from "../app/shared-runs.ts";
import {
  parseSince,
  ScorecardsError,
  scorecardsSteps,
  scorecardTargets,
} from "../app/view.ts";
import {
  isAmountUsd,
  isLabellingState,
  isRunningLimit,
  LABELLING_STATES,
} from "../domain/labelling.ts";
import type { ScorecardsView } from "../domain/scorecard.ts";
import type { LabellingSettings, ReportStatus } from "../ports/store.ts";
import { gitVersionsFor } from "./git-versions.ts";
import { labelDeps } from "./label-deps.ts";
import { labellingDepsFor } from "./labelling.ts";
import { reportDepsFor } from "./reports.ts";
import { scorecardsInput } from "./scorecards.ts";

const STATUS = { not_found: 404, bad_request: 400 } as const;

const REPORT_STATUSES = ["open", "investigating", "closed"] as const;

/** How many reports the inbox lists unless asked for fewer or more. */
const REPORTS_LIMIT = 50;

/** What each labelling setting takes. */
const SETTINGS: Record<
  keyof LabellingSettings,
  { ok: (v: unknown) => boolean; what: string }
> = {
  enabled: { ok: (v) => typeof v === "boolean", what: "true or false" },
  maxRunning: { ok: isRunningLimit, what: "a whole number above 0" },
  dailyUsd: { ok: isAmountUsd, what: "a number above 0" },
  taskUsd: { ok: isAmountUsd, what: "a number above 0" },
};

/** A query number of at least `min`; undefined when not asked, null when bad. */
function wholeQuery(
  raw: string | undefined,
  min: number,
): number | null | undefined {
  if (raw === undefined) return undefined;
  const n = Number(raw);
  return raw.trim() !== "" && Number.isInteger(n) && n >= min ? n : null;
}

export function evalsRoutes(app: Hono, deps: TaskServiceDeps): void {
  // The git history of each target's folder is read first, with async `git log`
  // calls (ADR 0171), then the store in short reads, so the server answers other
  // requests meanwhile. Identical requests share one computation (ADR 0188).
  const shared = sharedRuns<ScorecardsView>();
  app.get("/api/evals/scorecards", async (c) => {
    const target = c.req.query("target");
    const bucket = c.req.query("bucket");
    const rawSince = c.req.query("since");
    try {
      const view = await shared(
        JSON.stringify([target, bucket, rawSince]),
        async (reading) => {
          const since = parseSince(rawSince, deps.clock.now());
          const query = {
            ...(target && { target }),
            ...(bucket !== undefined && { bucket }),
            since,
          };
          const input = scorecardsInput(deps.definitions, deps.store.evals);
          const versions = await gitVersionsFor(
            scorecardTargets(input, query).map((t) => t.dir),
            since ?? undefined,
          );
          reading();
          const steps = scorecardsSteps({ ...input, versions }, query);
          let step = steps.next();
          while (!step.done) {
            await setImmediate();
            step = steps.next();
          }
          return step.value;
        },
      );
      return c.json(view);
    } catch (e) {
      if (e instanceof ScorecardsError)
        return c.json({ error: e.message }, STATUS[e.code]);
      throw e;
    }
  });

  // The human's label of a judged task: it joins the calibration of its judge.
  app.post("/api/evals/labels", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "body must be JSON" }, 400);
    }
    const o = (typeof body === "object" && body !== null ? body : {}) as Record<
      string,
      unknown
    >;
    for (const field of ["task_id", "rubric"] as const) {
      if (typeof o[field] !== "string" || o[field] === "") {
        return c.json({ error: `${field} is required` }, 400);
      }
    }
    try {
      return c.json(
        recordLabel(labelDeps(deps), {
          taskId: o.task_id as string,
          rubric: o.rubric as string,
          verdict: o.verdict as "pass" | "fail",
          by: "human",
        }),
      );
    } catch (e) {
      if (e instanceof LabelError) return c.json({ error: e.message }, 400);
      throw e;
    }
  });

  app.get("/api/evals/labels/queue", (c) => {
    const raw = c.req.query("limit");
    const limit = raw === undefined ? undefined : Number(raw);
    if (
      limit !== undefined &&
      (raw?.trim() === "" || !Number.isInteger(limit) || limit < 1)
    ) {
      return c.json({ error: "limit must be a whole number above 0" }, 400);
    }
    return c.json(labelQueue(labelDeps(deps), limit));
  });

  // The nav's "N to label": the queue's length without building its items.
  app.get("/api/evals/labels/count", (c) =>
    c.json({ total: labelCount(labelDeps(deps)) }),
  );

  // Automatic labelling (L2): the judged items and the dispatcher's settings.
  app.get("/api/evals/labelling", (c) => {
    const state = c.req.query("state");
    if (state && !isLabellingState(state)) {
      return c.json(
        { error: `state must be one of ${LABELLING_STATES.join(", ")}` },
        400,
      );
    }
    const limit = wholeQuery(c.req.query("limit"), 1);
    if (limit === null) {
      return c.json({ error: "limit must be a whole number above 0" }, 400);
    }
    const offset = wholeQuery(c.req.query("offset"), 0);
    if (offset === null) {
      return c.json({ error: "offset must be a whole number, 0 or more" }, 400);
    }
    const rubric = c.req.query("rubric");
    return c.json(
      labellingView(labellingDepsFor(deps), {
        ...(state && isLabellingState(state) && { state }),
        ...(rubric && { rubric }),
        ...(limit !== undefined && { limit }),
        ...(offset !== undefined && { offset }),
      }),
    );
  });

  app.put("/api/evals/labelling/settings", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "body must be JSON" }, 400);
    }
    const o = (typeof body === "object" && body !== null ? body : {}) as Record<
      string,
      unknown
    >;
    const patch: Record<string, unknown> = {};
    for (const [field, { ok, what }] of Object.entries(SETTINGS)) {
      if (o[field] === undefined) continue;
      if (!ok(o[field])) {
        return c.json({ error: `${field} must be ${what}`, field }, 400);
      }
      patch[field] = o[field];
    }
    return c.json(
      deps.store.evals.setLabellingSettings(
        patch as Partial<LabellingSettings>,
      ),
    );
  });

  app.get("/api/evals/calibration", (c) =>
    c.json(calibrationRows(labelDeps(deps), c.req.query("rubric"))),
  );

  // Runs are read from the store only; starting one is the CLI's and agentbus's.
  app.get("/api/evals/runs", (c) =>
    c.json({
      runs: runsReader(deps.store.evals).listRuns(c.req.query("target")),
    }),
  );

  app.get("/api/evals/runs/:id", (c) => {
    const view = runsReader(deps.store.evals).getRun(c.req.param("id"));
    return view ? c.json(view) : c.json({ error: "no such run" }, 404);
  });

  // The reports inbox (ADR 0173): read from the store, newest first.
  app.get("/api/evals/reports", (c) => {
    const target = c.req.query("target");
    const status = c.req.query("status");
    if (
      status !== undefined &&
      !(REPORT_STATUSES as readonly string[]).includes(status)
    ) {
      return c.json(
        { error: `status must be one of ${REPORT_STATUSES.join(", ")}` },
        400,
      );
    }
    const raw = c.req.query("limit");
    const limit = raw === undefined ? REPORTS_LIMIT : Number(raw);
    if (raw?.trim() === "" || !Number.isInteger(limit) || limit < 1) {
      return c.json({ error: "limit must be a whole number above 0" }, 400);
    }
    const reports = deps.store.evals.reports({
      ...(target && { target }),
      ...(status !== undefined && { status: status as ReportStatus }),
      limit,
    });
    return c.json({ reports: reports.map(reportView) });
  });

  app.get("/api/evals/reports/:id", (c) => {
    const report = deps.store.evals.getReport(c.req.param("id"));
    return report
      ? c.json(reportView(report))
      : c.json({ error: "no such report" }, 404);
  });

  // A person opens a report; the investigation, when one is due, is a task a
  // running server carries out.
  app.post("/api/evals/reports", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "body must be JSON" }, 400);
    }
    const args = (
      typeof body === "object" && body !== null ? body : {}
    ) as Record<string, unknown>;
    const parsed = parseReport(args);
    if ("error" in parsed) return c.json({ error: parsed.error }, 400);
    const made = openReport(reportDepsFor(deps), {
      ...parsed.action,
      reporter: "human",
    });
    if ("error" in made) return c.json({ error: made.error }, 400);
    return c.json({
      report: reportView(made.report),
      outcome: made.outcome,
      ...(made.startError !== undefined && {
        warning: `recorded, but its investigation did not start: ${made.startError}`,
      }),
    });
  });
}
