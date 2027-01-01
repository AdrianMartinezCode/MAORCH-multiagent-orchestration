import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  checkTopic,
  LEGACY_TOPIC,
  memoryDir,
  sanitizeKey,
} from "../../../src/features/memory/domain/model/topic-name.ts";

describe("topic-name", () => {
  it("checkTopic accepts lowercase words joined by '-', up to 48 characters", () => {
    expect(checkTopic("build-2")).toBeNull();
    expect(checkTopic("a".repeat(48))).toBeNull();
  });

  it("checkTopic says the legacy topic is read-only", () => {
    expect(LEGACY_TOPIC).toBe("legacy");
    expect(checkTopic(LEGACY_TOPIC)).toBe(
      "topic 'legacy' is read-only (the old MEMORY.md)",
    );
  });

  it("checkTopic refuses a bad or too long name", () => {
    for (const name of ["../x", "Up", "a--b", "", "a".repeat(49)]) {
      expect(checkTopic(name)).toBe(
        `bad topic name '${name}': lowercase letters and digits joined by '-', at most 48 characters`,
      );
    }
  });

  it("sanitizeKey makes the basename one safe path segment", () => {
    expect(sanitizeKey("/r/my app!")).toBe("my-app-");
    expect(sanitizeKey("/r/..hidden")).toBe("hidden");
    expect(sanitizeKey("/")).toBe("repo");
  });

  it("memoryDir joins the resolved root and the agent id", () => {
    expect(memoryDir("data/memory", "coder")).toBe(
      join(resolve("data/memory"), "coder"),
    );
  });
});
