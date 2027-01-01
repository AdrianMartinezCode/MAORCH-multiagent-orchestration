import { describe, expect, it } from "vitest";
import type { LogRow } from "../../../src/core/gate/domain/model/log-row.ts";
import type { AuditLogReader } from "../../../src/core/gate/ports/out/audit-log.reader.ts";
import { ListLogQuery } from "../../../src/core/gate/queries/list-log/list-log.query.ts";
import { ListLogUseCase } from "../../../src/core/gate/queries/list-log/list-log.use-case.ts";

class FakeAuditLogReader implements AuditLogReader {
  readonly calls: { thread?: string; limit?: number }[] = [];
  private readonly rows: LogRow[];
  constructor(rows: LogRow[] = []) {
    this.rows = rows;
  }
  read(opts: { thread?: string; limit?: number }): LogRow[] {
    this.calls.push(opts);
    return this.rows;
  }
}

const rows: LogRow[] = [
  {
    type: "audit",
    at: "2027-01-01T00:00:00.000Z",
    entry: {
      agent: "boss",
      action: "send",
      args: {},
      decision: "allow",
      rule: "r1",
    },
  },
  {
    type: "message",
    at: "2027-01-01T00:01:00.000Z",
    message: {
      id: "m1",
      thread: "t1",
      from: "human",
      to: "boss",
      kind: "tell",
      body: "hi",
      hops: 0,
      createdAt: "2027-01-01T00:01:00.000Z",
      status: "done",
      attempts: 1,
    },
  },
];

describe("ListLogUseCase", () => {
  it("passes the filter to the reader", () => {
    const reader = new FakeAuditLogReader();
    new ListLogUseCase(reader).execute(
      new ListLogQuery({ thread: "t1", limit: 5 }),
    );
    expect(reader.calls).toEqual([{ thread: "t1", limit: 5 }]);
  });

  it("returns the reader's rows as they are", () => {
    const result = new ListLogUseCase(new FakeAuditLogReader(rows)).execute(
      new ListLogQuery({}),
    );
    expect(result).toEqual(rows);
  });
});
