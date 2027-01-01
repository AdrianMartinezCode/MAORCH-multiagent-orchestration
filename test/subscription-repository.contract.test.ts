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

    it("starts a new subscriber at the cursor with nothing told", () => {
      expect(subs.state(who)).toBeNull();
      expect(subs.subscribe(who, made("task:t_1", "actionable"), 7)).toEqual({
        target: "task:t_1",
        level: "actionable",
        createdAt: T0,
      });
      expect(subs.state(who)).toEqual({ taskCursor: 7, told: [] });
    });

    it("updates the level on a second subscribe, keeping cursor, age and place", () => {
      subs.subscribe(who, made("task:t_1", "actionable"), 7);
      subs.subscribe(who, made("agent:a", "actionable"), 8);
      const again = subs.subscribe(who, made("task:t_1", "all", T1), 9);
      expect(again).toEqual({
        target: "task:t_1",
        level: "all",
        createdAt: T0,
      });
      expect(subs.list(who).map((s) => s.target)).toEqual([
        "task:t_1",
        "agent:a",
      ]);
      expect(subs.state(who)?.taskCursor).toBe(7);
    });

    it("keeps each session's subscriptions apart, oldest first", () => {
      subs.subscribe(who, made("task:t_2", "actionable"), 0);
      subs.subscribe(who, made("task:t_1", "actionable"), 0);
      subs.subscribe(other, made("agent:a", "all"), 0);
      expect(subs.list(who).map((s) => s.target)).toEqual([
        "task:t_2",
        "task:t_1",
      ]);
      expect(subs.list(other).map((s) => s.target)).toEqual(["agent:a"]);
    });

    it("says whether it unsubscribed something and keeps the subscriber", () => {
      subs.subscribe(who, made("task:t_1", "actionable"), 3);
      expect(subs.unsubscribe(other, "task:t_1")).toBe(false);
      expect(subs.unsubscribe(who, "task:t_1")).toBe(true);
      expect(subs.unsubscribe(who, "task:t_1")).toBe(false);
      expect(subs.list(who)).toEqual([]);
      expect(subs.state(who)).toEqual({ taskCursor: 3, told: [] });
    });

    it("records what was delivered, only for a known subscriber", () => {
      subs.subscribe(who, made("task:t_1", "actionable"), 3);
      subs.advance(who, { taskCursor: 9, told: ["a1", "q1"] });
      subs.advance(other, { taskCursor: 9, told: [] });
      expect(subs.state(who)).toEqual({ taskCursor: 9, told: ["a1", "q1"] });
      expect(subs.state(other)).toBeNull();
    });
  },
);
