// The behaviour every `ScheduleRepository` has; SQLite is the reference.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import type { ScheduleRepository } from "../src/core/schedule/ports/out/schedule.repository.ts";
import { FakeScheduleRepository } from "./core/fakes/fake-schedule.repository.ts";

type Opened = { schedules: ScheduleRepository; close: () => void };

const implementations: [string, () => Opened][] = [
  [
    "FakeScheduleRepository",
    () => ({ schedules: new FakeScheduleRepository(), close: () => {} }),
  ],
  [
    "SqliteScheduleRepository",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "schedules-contract-"));
      const store = new SqliteDatabase(join(dir, "agents.db"));
      return {
        schedules: store.schedules,
        close: () => {
          store.close();
          rmSync(dir, { recursive: true, force: true });
        },
      };
    },
  ],
];

const T0 = "2030-01-01T00:00:00.000Z";
const T1 = "2030-01-02T00:00:00.000Z";

describe.each(implementations)(
  "ScheduleRepository contract: %s",
  (_n, open) => {
    let schedules: ScheduleRepository;
    let close: () => void;

    beforeEach(() => {
      ({ schedules, close } = open());
    });

    afterEach(() => {
      close();
    });

    it("gets null for an unknown name", () => {
      schedules.setFired("daily", T0);

      expect(schedules.lastFired("nope")).toBeNull();
    });

    it("gives back the time that was set", () => {
      schedules.setFired("daily", T0);

      expect(schedules.lastFired("daily")).toBe(T0);
    });

    it("overwrites the time on setting again", () => {
      schedules.setFired("daily", T0);
      schedules.setFired("daily", T1);

      expect(schedules.lastFired("daily")).toBe(T1);
    });

    it("keeps names independent", () => {
      schedules.setFired("daily", T0);
      schedules.setFired("hourly", T1);

      expect(schedules.lastFired("daily")).toBe(T0);
      expect(schedules.lastFired("hourly")).toBe(T1);
    });
  },
);
