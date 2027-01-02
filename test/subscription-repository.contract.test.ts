// The behaviour every `SubscriptionRepository` has; SQLite is the reference.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import {
  Subscription,
  type SubscriptionLevel,
} from "../src/core/subscription/domain/model/subscription.ts";
import type { SubscriptionRepository } from "../src/core/subscription/ports/out/subscription.repository.ts";
import { InMemorySubscriptionRepository } from "./core/fakes/in-memory-subscription.repository.ts";

type Opened = { subs: SubscriptionRepository; close: () => void };

const implementations: [string, () => Opened][] = [
  [
    "InMemorySubscriptionRepository",
    () => ({ subs: new InMemorySubscriptionRepository(), close: () => {} }),
  ],
  [
    "SqliteSubscriptionRepository",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "subscriptions-contract-"));
      const store = new SqliteDatabase(join(dir, "agents.db"));
      return {
        subs: store.subscriptions,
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

/** A subscription made at `at`. */
const made = (target: string, level: SubscriptionLevel, at = T0) =>
  Subscription.create({ target, level, at });

const who = { caller: "external:term", session: "s1" };
const other = { caller: "external:term", session: "" };

describe.each(implementations)(
  "SubscriptionRepository contract: %s",
  (_n, open) => {
    let subs: SubscriptionRepository;
    let close: () => void;

    beforeEach(() => {
      ({ subs, close } = open());
    });

    afterEach(() => {
      close();
    });

    /** A subscriber starting at `cursor`, with nothing told. */
    const start = (as: typeof who, cursor: number) =>
      subs.start(as, { taskCursor: cursor, told: [] }, T0);

    it("starts a new subscriber at the cursor with nothing told", () => {
      expect(subs.state(who)).toBeNull();
      start(who, 7);
      subs.save(who, made("task:t_1", "actionable"));
      expect(subs.list(who)).toEqual([
        { target: "task:t_1", level: "actionable", createdAt: T0 },
      ]);
      expect(subs.state(who)).toEqual({ taskCursor: 7, told: [] });
    });

    it("overwrites the state of a known subscriber, keeping what it follows", () => {
      start(who, 7);
      subs.save(who, made("task:t_1", "actionable"));
      subs.start(who, { taskCursor: 9, told: ["a1"] }, T1);
      expect(subs.state(who)).toEqual({ taskCursor: 9, told: ["a1"] });
      expect(subs.list(who)).toEqual([made("task:t_1", "actionable")]);
    });

    it("replaces level and createdAt on a second save, keeping cursor and place", () => {
      start(who, 7);
      subs.save(who, made("task:t_1", "actionable"));
      subs.save(who, made("agent:a", "actionable", T1));
      subs.save(who, made("task:t_1", "all", T1));
      // Both are as old now: the order is that of their first save.
      expect(subs.list(who)).toEqual([
        made("task:t_1", "all", T1),
        made("agent:a", "actionable", T1),
      ]);
      expect(subs.state(who)?.taskCursor).toBe(7);
    });

    it("keeps each session's subscriptions apart, oldest first", () => {
      start(who, 0);
      start(other, 0);
      subs.save(who, made("task:t_2", "actionable"));
      subs.save(who, made("task:t_1", "actionable"));
      subs.save(other, made("agent:a", "all"));
      expect(subs.list(who).map((s) => s.target)).toEqual([
        "task:t_2",
        "task:t_1",
      ]);
      expect(subs.list(other).map((s) => s.target)).toEqual(["agent:a"]);
    });

    it("says whether it unsubscribed something and keeps the subscriber", () => {
      start(who, 3);
      subs.save(who, made("task:t_1", "actionable"));
      expect(subs.unsubscribe(other, "task:t_1")).toBe(false);
      expect(subs.unsubscribe(who, "task:t_1")).toBe(true);
      expect(subs.unsubscribe(who, "task:t_1")).toBe(false);
      expect(subs.list(who)).toEqual([]);
      expect(subs.state(who)).toEqual({ taskCursor: 3, told: [] });
    });

    it("records what was delivered, only for a known subscriber", () => {
      start(who, 3);
      subs.save(who, made("task:t_1", "actionable"));
      subs.advance(who, { taskCursor: 9, told: ["a1", "q1"] });
      subs.advance(other, { taskCursor: 9, told: [] });
      expect(subs.state(who)).toEqual({ taskCursor: 9, told: ["a1", "q1"] });
      expect(subs.state(other)).toBeNull();
    });
  },
);
