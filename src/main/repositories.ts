// What the class that opens the database hands out, every field of it. Only
// the code that opens it and passes those fields on names this; a module names
// in its own deps the repositories it uses.

import type { SqliteDatabase } from "../adapters/out/sqlite/sqlite-database.ts";

export type Repositories = Pick<SqliteDatabase, keyof SqliteDatabase>;
