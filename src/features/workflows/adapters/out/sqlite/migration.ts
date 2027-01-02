import type { Migration } from "../../../../adapter-types.ts";

// No row of these tables is deleted and no version changes: the triggers refuse
// it, also as an `OR REPLACE`, which fires no delete trigger. Nothing here
// refers to tasks or plugins, so nothing cascades in from them.
const SHAPES_SQL = `
-- Workflow shapes, one row per shape (version 30).
CREATE TABLE IF NOT EXISTS workflow_shapes (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  scope          TEXT NOT NULL,
  lifetime       TEXT NOT NULL CHECK (lifetime IN ('ephemeral', 'persistent')),
  status         TEXT NOT NULL CHECK (status IN
                   ('draft', 'active', 'archived', 'expired')),
  top_task       TEXT,
  system         INTEGER NOT NULL DEFAULT 0 CHECK (system IN (0, 1)),
  from_shape     TEXT,
  from_version   INTEGER,
  latest_version INTEGER NOT NULL,
  CHECK ((lifetime = 'ephemeral') = (top_task IS NOT NULL)),
  CHECK ((from_shape IS NULL) = (from_version IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS workflow_shapes_name
  ON workflow_shapes (scope, name)
  WHERE lifetime = 'persistent' AND status IN ('active', 'draft');
CREATE INDEX IF NOT EXISTS workflow_shapes_tree
  ON workflow_shapes (top_task) WHERE top_task IS NOT NULL;

-- Every version of a shape (version 30).
CREATE TABLE IF NOT EXISTS workflow_shape_versions (
  shape_id      TEXT NOT NULL REFERENCES workflow_shapes (id),
  version       INTEGER NOT NULL,
  title         TEXT NOT NULL,
  description   TEXT NOT NULL,
  when_to_use   TEXT NOT NULL,
  not_for       TEXT NOT NULL,
  graph         TEXT NOT NULL,
  origin_kind   TEXT NOT NULL CHECK (origin_kind IN
                  ('maorch', 'plugin', 'agent', 'human')),
  origin_id     TEXT NOT NULL,
  made_by_agent TEXT,
  made_by_task  TEXT,
  made_at       TEXT NOT NULL,
  tainted       INTEGER NOT NULL CHECK (tainted IN (0, 1)),
  PRIMARY KEY (shape_id, version)
);

-- Defaults that were switched; '*' is all of them, no row means on (version 30).
CREATE TABLE IF NOT EXISTS workflow_default_switches (
  name       TEXT PRIMARY KEY,
  is_on      INTEGER NOT NULL CHECK (is_on IN (0, 1)),
  updated_at TEXT NOT NULL
);

CREATE TRIGGER IF NOT EXISTS workflow_shapes_kept
  BEFORE DELETE ON workflow_shapes
  BEGIN SELECT RAISE(ABORT, 'a workflow shape is never deleted'); END;
CREATE TRIGGER IF NOT EXISTS workflow_shapes_not_replaced
  BEFORE INSERT ON workflow_shapes
  WHEN EXISTS (SELECT 1 FROM workflow_shapes WHERE id = NEW.id)
  BEGIN SELECT RAISE(ABORT, 'a workflow shape is never replaced'); END;
CREATE TRIGGER IF NOT EXISTS workflow_shape_versions_kept
  BEFORE DELETE ON workflow_shape_versions
  BEGIN SELECT RAISE(ABORT, 'a version of a workflow shape is never deleted'); END;
CREATE TRIGGER IF NOT EXISTS workflow_shape_versions_fixed
  BEFORE UPDATE ON workflow_shape_versions
  BEGIN SELECT RAISE(ABORT, 'a version of a workflow shape never changes'); END;
CREATE TRIGGER IF NOT EXISTS workflow_shape_versions_not_replaced
  BEFORE INSERT ON workflow_shape_versions
  WHEN EXISTS (SELECT 1 FROM workflow_shape_versions
    WHERE shape_id = NEW.shape_id AND version = NEW.version)
  BEGIN SELECT RAISE(ABORT, 'a version of a workflow shape is never replaced'); END;
CREATE TRIGGER IF NOT EXISTS workflow_default_switches_kept
  BEFORE DELETE ON workflow_default_switches
  BEGIN SELECT RAISE(ABORT, 'a switch of a default is never deleted'); END;
`;

/** Idempotent: it may run on a fresh file right after the core schema. */
export const SHAPES_MIGRATION: Migration = {
  version: 30,
  up: (db) => {
    db.exec(SHAPES_SQL);
  },
};
