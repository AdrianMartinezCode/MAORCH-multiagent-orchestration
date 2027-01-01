// What the class that opens the database hands out, every field of it. Only
// the code that opens it and passes those fields on names this; a module names
// in its own deps the repositories it uses.

import type { SqliteStore } from "../adapters/out/sqlite/sqlite-store.ts";

export type Store = Pick<SqliteStore, keyof SqliteStore>;
