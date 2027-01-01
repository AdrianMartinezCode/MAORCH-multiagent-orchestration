import { describe, expect, it } from "vitest";
import {
  fillTemplate,
  templateProblems,
  templateReferences,
} from "../../../src/features/workflows/domain/model/template.ts";

const malformed: [string, string][] = [
  ["{{ a }}", " a "],
  ["{{a.b}}", "a.b"],
  ["{{1a}}", "1a"],
  ["{{}}", "{{}}"],
  ["{{{a}}}", "{a"],
  ["{{first\nsecond}}", "first\nsecond"],
];

describe("templateReferences", () => {
  it("lists each name once, in the order of first use", () => {
    expect(templateReferences("{{b}} {{_a-1}} {{b}} {{C}} {{_a-1}}")).toEqual([
      "b",
      "_a-1",
      "C",
    ]);
  });

  it("does not list malformed references", () => {
    const text = malformed.map(([written]) => written).join(" ");
    expect(templateReferences(`${text} {{ok}}`)).toEqual(["ok"]);
  });
});

describe("templateProblems", () => {
  it("finds none in references, single braces and an unclosed pair", () => {
    expect(templateProblems("{{a}} { b } {c} }} {{ d")).toEqual([]);
  });

  it.each(malformed)("reports %j", (written, offending) => {
    const found = templateProblems(`before ${written} after`);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(offending);
  });

  it("lists every malformed text", () => {
    const found = templateProblems("{{ x }} {{ok}} {{y.z}}");
    expect(found).toHaveLength(2);
    expect(found[0]).toContain(" x ");
    expect(found[1]).toContain("y.z");
  });
});

describe("fillTemplate", () => {
  it("puts a text value in as it is, at every use", () => {
    expect(fillTemplate("{{a}} and {{a}}", { a: 'say "hi"' })).toBe(
      'say "hi" and say "hi"',
    );
  });

  it("writes numbers and booleans as text", () => {
    expect(fillTemplate("{{n}} {{b}}", { n: 0, b: false })).toBe("0 false");
  });

  it("writes lists and objects as JSON", () => {
    expect(fillTemplate("{{l}} {{o}}", { l: ["a", 1], o: { k: true } })).toBe(
      '["a",1] {"k":true}',
    );
  });

  it("writes nothing for a missing value", () => {
    const text = "[{{gone}}{{nil}}{{unset}}{{constructor}}]";
    expect(fillTemplate(text, { nil: null, unset: undefined })).toBe("[]");
  });

  it("inserts values once, leaving braces and dollar signs in them", () => {
    expect(fillTemplate("{{a}} {{b}}", { a: "{{b}} $& $1", b: "{{a}}" })).toBe(
      "{{b}} $& $1 {{a}}",
    );
  });

  it("leaves malformed braces unchanged", () => {
    const text = `${malformed.map(([written]) => written).join(" ")} { a } {{`;
    expect(fillTemplate(text, { a: "x" })).toBe(text);
  });
});
