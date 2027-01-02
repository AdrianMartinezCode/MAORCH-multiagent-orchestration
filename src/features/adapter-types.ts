// The adapter slots of a feature module (ADR 0142). Read only by
// `adapters/in/http`, `adapters/out/sqlite`, `adapters/in/cli` and `main`, through
// `adapter-registry.ts`; core never imports this file. The core slots are in
// `types.ts`.
import type Database from "better-sqlite3";
import type { Hono } from "hono";
import type { CommandContext } from "../adapters/in/cli/command-context.ts";
import type { FeatureDeps } from "./feature-deps.ts";
import type { Feature, FeatureRepositories, FeatureUseCases } from "./types.ts";

/** A schema step with its global `user_version` number; runs after the core schema. */
export type Migration = {
  version: number;
  up: (db: Database.Database) => void;
};

/** A `pnpm cli` subcommand a feature adds. */
export type CliCommand = {
  name: string;
  /** Its line in the usage text. */
  usage: string;
  /** The exit code it returns, 0 when none (ADR 0136); a thrown error exits 1. */
  run: (
    ctx: Omit<CommandContext, "store"> & {
      json: boolean;
      /** The parsed global options, such as `--memory` (ADR 0132). */
      flags: Readonly<Record<string, string | boolean | string[] | undefined>>;
      /** A line to stderr, as written: no `error: ` prefix. */
      err: (line: string) => void;
      /**
       * The task use cases and the gate of this database and its plugins, for a
       * command that starts work; the rules engine starts on the first call.
       */
      taskDeps: () => Promise<FeatureDeps>;
      /** What the features offer, each its own use cases. */
      features: FeatureUseCases;
    },
    args: string[],
  ) => Promise<number | undefined> | Promise<void> | number | undefined | void;
};

/** What the server knows besides the task use cases' deps: where the agents and their notes are. */
export type RouteEnv = {
  agentsDir: string;
  /** Where agents' notes live; default `data/memory` (ADR 0125). */
  memoryRoot?: string;
};

/** Stops what a feature's `onStart` started. */
export type FeatureStop = () => void | Promise<void>;

/** What a feature adds on the outside: HTTP routes, schema steps, CLI commands, its repositories. */
export type FeatureAdapters = {
  migrations?: Migration[];
  /**
   * Builds the repositories the feature owns from the shared database (ADR
   * 0142). Read by the SQLite store only.
   */
  stores?: (db: Database.Database) => Partial<FeatureRepositories>;
  routes?: (app: Hono, deps: FeatureDeps, env: RouteEnv) => void;
  cli?: CliCommand[];
  /**
   * Called once when the server starts, with the task use cases' deps; the stack
   * calls it next to the watchdog. It may return how to stop what it started:
   * the stack calls that when it closes, before the database closes.
   */
  // biome-ignore lint/suspicious/noConfusingVoidType: a start with nothing to stop returns nothing
  onStart?: (deps: FeatureDeps) => void | FeatureStop;
};

/** A feature module as its `index.ts` writes it: both kinds of slot. */
export type FullFeature = Feature & FeatureAdapters;

export const defineFeature = (f: FullFeature): FullFeature => f;
