// Schedules (ADR 0038): what one is, and when it is due.

import type { AgentId } from "../../../agent/domain/model/agent-id.ts";

export type Schedule = {
  readonly name: string;
  readonly to: AgentId;
  readonly body: string;
  readonly every: { readonly n: number; readonly unit: "m" | "h" | "d" };
  /** Local `HH:MM`, only for day schedules. */
  readonly at?: { readonly hour: number; readonly minute: number };
};

/** What became of one schedule: `skipped` is due, but for an unknown agent. */
export type Firing = "fired" | "skipped" | "not-due";

const MINUTE = 60_000;
const UNIT_MS = { m: MINUTE, h: 60 * MINUTE, d: 24 * 60 * MINUTE };

export const Schedule = {
  /** Makes every new schedule. */
  create: ({ name, to, body, every, at }: Schedule): Schedule => ({
    name,
    to,
    body,
    every,
    ...(at && { at }),
  }),

  /**
   * The first time after `last` the schedule is due. Interval schedules are due
   * one period after `last`. Day schedules with `at` are due at the first local
   * HH:MM after `last`, plus `n - 1` days.
   */
  nextDue(schedule: Schedule, last: Date): Date {
    const { every, at } = schedule;
    if (!at) return new Date(last.getTime() + every.n * UNIT_MS[every.unit]);
    const next = new Date(last);
    // The hour is set again on each day: one the clock change skips moves it.
    const addDays = (days: number) => {
      next.setDate(next.getDate() + days);
      next.setHours(at.hour, at.minute, 0, 0);
    };
    addDays(0);
    if (next <= last) addDays(1);
    addDays(every.n - 1);
    return next;
  },
};
