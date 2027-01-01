// The behaviour every `ExternalCallerRepository` has; SQLite is the reference.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { ExternalCallerExistsError } from "../src/core/external-caller/domain/errors/external-caller-exists.error.ts";
import type { ExternalCaller } from "../src/core/external-caller/domain/model/external-caller.ts";
import type { ExternalCallerRepository } from "../src/core/external-caller/ports/out/external-caller.repository.ts";
import { InMemoryExternalCallerRepository } from "./core/fakes/in-memory-external-caller.repository.ts";
import { refusal } from "./core/fakes/refusal.ts";

type Opened = { externals: ExternalCallerRepository; close: () => void };

const implementations: [string, () => Opened][] = [
  [
    "InMemoryExternalCallerRepository",
    () => ({
      externals: new InMemoryExternalCallerRepository(),
      close: () => {},
    }),
  ],
  [
    "SqliteExternalCallerRepository",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "externals-contract-"));
      const store = new SqliteDatabase(join(dir, "agents.db"));
      return {
        externals: store.externals,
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

const external = (over: Partial<ExternalCaller> = {}): ExternalCaller => ({
  name: "term",
  createdAt: T0,
  canApprove: false,
  trustsAnswers: false,
  ...over,
});

const full = () =>
  external({ lastSeenAt: T1, canApprove: true, trustsAnswers: true });

/** Changes a caller's copy. */
const scribble = (caller: ExternalCaller) => {
  Object.assign(caller, { createdAt: T1, canApprove: true });
};

describe.each(implementations)(
  "ExternalCallerRepository contract: %s",
  (_n, open) => {
    let externals: ExternalCallerRepository;
    let close: () => void;

    beforeEach(() => {
      ({ externals, close } = open());
    });

    afterEach(() => {
      close();
    });

    it("gives back an added caller without lastSeenAt", () => {
      externals.add(external(), "t1");

      expect(externals.get("term")).toStrictEqual(external());
    });

    it("keeps an added caller as given", () => {
      externals.add(full(), "t1");

      expect(externals.get("term")).toStrictEqual(full());
    });

    it("refuses a taken name and keeps the first caller and token", () => {
      externals.add(external(), "t1");

      expect(refusal(() => externals.add(full(), "t2"))).toEqual([
        ExternalCallerExistsError,
        "external:term exists; remove it first",
      ]);
      expect(externals.byToken("t1")).toStrictEqual(external());
      expect(externals.byToken("t2")).toBeNull();
    });

    it("gets null for an unknown name", () => {
      externals.add(external(), "t1");

      expect(externals.get("nope")).toBeNull();
    });

    it("saves lastSeenAt, canApprove and trustsAnswers", () => {
      externals.add(external(), "t1");

      externals.save(full());

      expect(externals.get("term")).toStrictEqual(full());
      expect(externals.byToken("t1")).toStrictEqual(full());
    });

    it("stores nothing on saving an unknown name", () => {
      expect(() => externals.save(external())).not.toThrow();
      expect(externals.list()).toEqual([]);
    });

    it("lists by name", () => {
      externals.add(external({ name: "b" }), "t1");
      externals.add(external({ name: "a" }), "t2");

      expect(externals.list()).toStrictEqual([
        external({ name: "a" }),
        external({ name: "b" }),
      ]);
    });

    it("removes a caller and its token, once", () => {
      externals.add(external(), "t1");

      expect(externals.remove("term")).toBe(true);
      expect(externals.get("term")).toBeNull();
      expect(externals.byToken("t1")).toBeNull();
      expect(externals.remove("term")).toBe(false);
    });

    it("finds a caller by its token without marking it seen", () => {
      externals.add(external(), "t1");

      expect(externals.byToken("t1")).toStrictEqual(external());
      expect(externals.get("term")).toStrictEqual(external());
    });

    it("gets null for an unknown token", () => {
      externals.add(external(), "t1");

      expect(externals.byToken("t2")).toBeNull();
    });

    it("is not changed through a given or returned object", () => {
      const given = external();
      externals.add(given, "t1");
      scribble(given);
      for (const got of [
        externals.get("term"),
        externals.byToken("t1"),
        ...externals.list(),
      ]) {
        if (!got) throw new Error("not stored");
        scribble(got);
      }

      expect(externals.get("term")).toStrictEqual(external());
    });
  },
);
