// What a verifier's result says (ADR 0119): its verdict is the first line.

export type Verdict = "pass" | "fail" | "unknown";
export type Severity = "blocking" | "minor";
export type Finding = { severity: Severity; text: string };

const VERDICT =
  /^verdict\s*:?\s*(pass(?:ed)?|fail(?:ed)?|unknown|no findings|\d+\s+findings?)\b/i;
const FINDING = /^[-*]\s+(?:\[(blocking|minor)\]\s*)?(.+)$/i;

/**
 * The verdict and findings of a verifier's result. The verdict is its first
 * non-empty line, `Verdict: pass|fail|unknown` (markdown bold and backticks
 * allowed; the reviewer's `no findings` / `N findings` read as pass / fail).
 * When any list item carries `[blocking]` or `[minor]`, the findings are those
 * tagged items, wherever they are, so the evidence lists a verifier adds below
 * (criteria met, commands run) are not findings. Otherwise they are the first
 * run of list items after the verdict. An untagged finding is blocking, unless
 * the verdict is pass: a pass has no blocking findings by definition.
 */
export function parseVerdict(result: string | undefined): {
  verdict: Verdict;
  findings: Finding[];
} {
  const lines = (result ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  const first = (lines[0] ?? "").replace(/[*`_]/g, "").trim();
  const m = VERDICT.exec(first);
  if (!m) return { verdict: "unknown", findings: [] };
  const word = (m[1] as string).toLowerCase();
  const verdict: Verdict = word.startsWith("pass")
    ? "pass"
    : word === "unknown"
      ? "unknown"
      : word === "no findings" || /^0\s/.test(word)
        ? "pass"
        : "fail";
  const items = lines.slice(1).map((l) => FINDING.exec(l));
  const tagged = items.filter((f) => f?.[1] !== undefined);
  let picked: RegExpExecArray[];
  if (tagged.length > 0) {
    picked = tagged as RegExpExecArray[];
  } else {
    // The first run of list items: prose may come before it, not inside it.
    const start = items.findIndex((f) => f !== null);
    const end = items.findIndex((f, i) => i > start && f === null);
    picked = (
      start < 0 ? [] : items.slice(start, end < 0 ? undefined : end)
    ) as RegExpExecArray[];
  }
  const untagged: Severity = verdict === "pass" ? "minor" : "blocking";
  const findings: Finding[] = picked.map((f) => ({
    severity: (f[1]?.toLowerCase() as Severity | undefined) ?? untagged,
    text: (f[2] as string).trim(),
  }));
  return { verdict, findings };
}

/** A finding's text for comparing iterations: lower case, words only. */
export function findingKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9:./_-]+/g, " ")
    .replace(/[.\s]+$/, "")
    .trim();
}
