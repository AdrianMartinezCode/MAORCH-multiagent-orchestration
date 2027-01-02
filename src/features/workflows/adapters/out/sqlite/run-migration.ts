import type { Migration } from "../../../../adapter-types.ts";

// The record of what was executed: no row is deleted, a graph and an ended
// attempt never change. The triggers refuse it, also as an `OR REPLACE`, which
// fires no delete trigger. Nothing here refers to tasks, questions or shapes, so
// nothing cascades in from them.
const RUNS_SQL = `
-- Workflow runs, one row per run (version 32).
CREATE TABLE IF NOT EXISTS workflow_runs (
  id               TEXT PRIMARY KEY,
  owner_agent      TEXT NOT NULL,
  owner_task       TEXT NOT NULL,
  shape_id         TEXT NOT NULL,
  shape_version    INTEGER NOT NULL,
  made             TEXT NOT NULL CHECK (made IN ('used', 'adapted', 'drawn')),
  from_shape       TEXT,
  from_version     INTEGER,
  parent_run       TEXT REFERENCES workflow_runs (id),
  parent_node      TEXT,
  parent_execution INTEGER,
  parent_item      INTEGER,
  parent_try       INTEGER,
  status           TEXT NOT NULL CHECK (status IN ('open', 'ended', 'canceled')),
  result           TEXT CHECK (result IN ('success', 'failed', 'stopped')),
  budget_usd       REAL,
  state            TEXT NOT NULL,
  counter          INTEGER NOT NULL,
  started_at       TEXT NOT NULL,
  ended_at         TEXT,
  CHECK ((from_shape IS NULL) = (from_version IS NULL)),
  CHECK ((parent_run IS NULL) = (parent_node IS NULL)
     AND (parent_run IS NULL) = (parent_execution IS NULL)
     AND (parent_run IS NULL) = (parent_try IS NULL)
     AND (parent_item IS NULL OR parent_run IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS workflow_runs_open
  ON workflow_runs (started_at) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS workflow_runs_owner_task
  ON workflow_runs (owner_task, started_at);
CREATE INDEX IF NOT EXISTS workflow_runs_started
  ON workflow_runs (started_at);

-- One row per graph a run had, never changed (version 32).
CREATE TABLE IF NOT EXISTS workflow_run_graphs (
  run_id     TEXT NOT NULL REFERENCES workflow_runs (id),
  revision   INTEGER NOT NULL,
  graph      TEXT NOT NULL,
  parameters TEXT NOT NULL,
  shapes     TEXT NOT NULL,
  made_by    TEXT NOT NULL,
  why        TEXT NOT NULL,
  made_at    TEXT NOT NULL,
  PRIMARY KEY (run_id, revision)
);

-- The work of a run: a node, its execution, an item and a try (version 32).
CREATE TABLE IF NOT EXISTS workflow_run_attempts (
  seq           INTEGER PRIMARY KEY,
  run_id        TEXT NOT NULL REFERENCES workflow_runs (id),
  node          TEXT NOT NULL,
  execution     INTEGER NOT NULL,
  item          INTEGER CHECK (item >= 0),
  try           INTEGER NOT NULL CHECK (try >= 1),
  state         TEXT NOT NULL CHECK (state IN
                  ('waiting', 'running', 'held', 'ended')),
  reason        TEXT,
  task_id       TEXT,
  nested_run_id TEXT,
  question_id   TEXT,
  message_id    TEXT,
  outcome       TEXT,
  outputs       TEXT,
  error         TEXT,
  cost_usd      REAL NOT NULL,
  started_at    TEXT,
  ended_at      TEXT,
  told          INTEGER NOT NULL CHECK (told IN (0, 1)),
  reminded      INTEGER NOT NULL CHECK (reminded IN (0, 1)),
  owner_reminded INTEGER NOT NULL CHECK (owner_reminded IN (0, 1)),
  asked_rule    TEXT,
  approved      INTEGER NOT NULL CHECK (approved IN (0, 1)),
  CHECK ((task_id IS NOT NULL) + (nested_run_id IS NOT NULL)
       + (question_id IS NOT NULL) + (message_id IS NOT NULL) <= 1)
);
-- No item counts as -1: NULLs would never collide.
CREATE UNIQUE INDEX IF NOT EXISTS workflow_run_attempts_key
  ON workflow_run_attempts (run_id, node, execution, coalesce(item, -1), try);
CREATE UNIQUE INDEX IF NOT EXISTS workflow_run_attempts_task
  ON workflow_run_attempts (task_id) WHERE task_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS workflow_run_attempts_nested_run
  ON workflow_run_attempts (nested_run_id) WHERE nested_run_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS workflow_run_attempts_question
  ON workflow_run_attempts (question_id) WHERE question_id IS NOT NULL;

CREATE TRIGGER IF NOT EXISTS workflow_runs_kept
  BEFORE DELETE ON workflow_runs
  BEGIN SELECT RAISE(ABORT, 'a workflow run is never deleted'); END;
CREATE TRIGGER IF NOT EXISTS workflow_runs_not_replaced
  BEFORE INSERT ON workflow_runs
  WHEN EXISTS (SELECT 1 FROM workflow_runs WHERE id = NEW.id)
  BEGIN SELECT RAISE(ABORT, 'a workflow run is never replaced'); END;
CREATE TRIGGER IF NOT EXISTS workflow_runs_id_fixed
  BEFORE UPDATE ON workflow_runs
  WHEN NEW.id IS NOT OLD.id
  BEGIN SELECT RAISE(ABORT, 'the id of a workflow run never changes'); END;
CREATE TRIGGER IF NOT EXISTS workflow_run_graphs_kept
  BEFORE DELETE ON workflow_run_graphs
  BEGIN SELECT RAISE(ABORT, 'a graph of a workflow run is never deleted'); END;
CREATE TRIGGER IF NOT EXISTS workflow_run_graphs_fixed
  BEFORE UPDATE ON workflow_run_graphs
  BEGIN SELECT RAISE(ABORT, 'a graph of a workflow run never changes'); END;
CREATE TRIGGER IF NOT EXISTS workflow_run_graphs_not_replaced
  BEFORE INSERT ON workflow_run_graphs
  WHEN EXISTS (SELECT 1 FROM workflow_run_graphs
    WHERE run_id = NEW.run_id AND revision = NEW.revision)
  BEGIN SELECT RAISE(ABORT, 'a graph of a workflow run is never replaced'); END;
CREATE TRIGGER IF NOT EXISTS workflow_run_attempts_kept
  BEFORE DELETE ON workflow_run_attempts
  BEGIN SELECT RAISE(ABORT, 'an attempt of a workflow run is never deleted'); END;
CREATE TRIGGER IF NOT EXISTS workflow_run_attempts_not_replaced
  BEFORE INSERT ON workflow_run_attempts
  WHEN EXISTS (SELECT 1 FROM workflow_run_attempts
    WHERE seq = NEW.seq
      OR (run_id = NEW.run_id AND node = NEW.node
        AND execution = NEW.execution AND item IS NEW.item AND try = NEW.try)
      OR task_id = NEW.task_id
      OR nested_run_id = NEW.nested_run_id
      OR question_id = NEW.question_id)
  BEGIN SELECT RAISE(ABORT, 'an attempt of a workflow run is never replaced'); END;
CREATE TRIGGER IF NOT EXISTS workflow_run_attempts_ended
  BEFORE UPDATE ON workflow_run_attempts
  WHEN OLD.state = 'ended'
  BEGIN SELECT RAISE(ABORT, 'an ended attempt never changes'); END;
CREATE TRIGGER IF NOT EXISTS workflow_run_attempts_key_fixed
  BEFORE UPDATE ON workflow_run_attempts
  WHEN NEW.seq IS NOT OLD.seq OR NEW.run_id IS NOT OLD.run_id
    OR NEW.node IS NOT OLD.node OR NEW.execution IS NOT OLD.execution
    OR NEW.item IS NOT OLD.item OR NEW.try IS NOT OLD.try
  BEGIN SELECT RAISE(ABORT, 'an attempt stays the one it is'); END;
CREATE TRIGGER IF NOT EXISTS workflow_run_attempts_work_kept
  BEFORE UPDATE ON workflow_run_attempts
  WHEN EXISTS (SELECT 1 FROM workflow_run_attempts
    WHERE seq IS NOT OLD.seq
      AND (task_id = NEW.task_id OR nested_run_id = NEW.nested_run_id
        OR question_id = NEW.question_id))
  BEGIN SELECT RAISE(ABORT, 'the work of another attempt is not taken'); END;
`;

/** Idempotent: it may run on a fresh file right after the core schema. */
export const RUNS_MIGRATION: Migration = {
  version: 32,
  up: (db) => {
    db.exec(RUNS_SQL);
  },
};
