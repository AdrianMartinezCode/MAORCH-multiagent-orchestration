// Named outside callers `external:<name>` with lasting tokens (ADR 0066).
import { createHash } from "node:crypto";
import type Database from "better-sqlite3";
import { ExternalCallerExistsError } from "../../../core/external-caller/domain/errors/external-caller-exists.error.ts";
import type { ExternalCaller } from "../../../core/external-caller/domain/model/external-caller.ts";
import type { ExternalCallerRepository } from "../../../core/external-caller/ports/out/external-caller.repository.ts";
import { now } from "./rows.ts";

const hash = (token: string) =>
  createHash("sha256").update(token).digest("hex");

type Row = {
  name: string;
  created_at: string;
  last_seen_at: string | null;
  can_approve: number;
  trust_answers: number;
};

const toExternal = (r: Row): ExternalCaller => ({
  name: r.name,
  createdAt: r.created_at,
  canApprove: r.can_approve === 1,
  trustsAnswers: r.trust_answers === 1,
  ...(r.last_seen_at !== null && { lastSeenAt: r.last_seen_at }),
});

export class SqliteExternalCallerRepository
  implements ExternalCallerRepository
{
  constructor(private readonly db: Database.Database) {}

  add(caller: ExternalCaller, token: string): void {
    try {
      this.db
        .prepare(
          "INSERT INTO externals (name, token_hash, created_at, last_seen_at, can_approve, trust_answers) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .run(
          caller.name,
          hash(token),
          caller.createdAt,
          caller.lastSeenAt ?? null,
          caller.canApprove ? 1 : 0,
          caller.trustsAnswers ? 1 : 0,
        );
    } catch (e) {
      if (String(e).includes("UNIQUE")) {
        throw new ExternalCallerExistsError(caller.name);
      }
      throw e;
    }
  }

  get(name: string): ExternalCaller | null {
    const row = this.db
      .prepare("SELECT * FROM externals WHERE name = ?")
      .get(name) as Row | undefined;
    return row ? toExternal(row) : null;
  }

  save(caller: ExternalCaller): void {
    this.db
      .prepare(
        "UPDATE externals SET last_seen_at = ?, can_approve = ?, trust_answers = ? WHERE name = ?",
      )
      .run(
        caller.lastSeenAt ?? null,
        caller.canApprove ? 1 : 0,
        caller.trustsAnswers ? 1 : 0,
        caller.name,
      );
  }

  setCanApprove(name: string, on: boolean): boolean {
    return (
      this.db
        .prepare("UPDATE externals SET can_approve = ? WHERE name = ?")
        .run(on ? 1 : 0, name).changes > 0
    );
  }

  setTrustAnswers(name: string, on: boolean): boolean {
    return (
      this.db
        .prepare("UPDATE externals SET trust_answers = ? WHERE name = ?")
        .run(on ? 1 : 0, name).changes > 0
    );
  }

  list(): ExternalCaller[] {
    return (
      this.db.prepare("SELECT * FROM externals ORDER BY name").all() as Row[]
    ).map(toExternal);
  }

  remove(name: string): boolean {
    return (
      this.db.prepare("DELETE FROM externals WHERE name = ?").run(name)
        .changes > 0
    );
  }

  byToken(token: string | undefined): ExternalCaller | null {
    if (!token) return null;
    // A lookup by hash: comparing digests leaks nothing useful about the token.
    const row = this.db
      .prepare("SELECT * FROM externals WHERE token_hash = ?")
      .get(hash(token)) as Row | undefined;
    if (!row) return null;
    const seen = now();
    this.db
      .prepare("UPDATE externals SET last_seen_at = ? WHERE name = ?")
      .run(seen, row.name);
    return toExternal({ ...row, last_seen_at: seen });
  }
}
