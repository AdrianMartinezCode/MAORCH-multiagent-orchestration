// What a verifier's result says (ADR 0119, 0212): its verdict is the first line
// that starts with `Verdict`, or the line after a bare `Verdict` heading.

export type Verdict = "pass" | "fail" | "unknown";
export type Severity = "blocking" | "minor";
export type Finding = { severity: Severity; text: string };

// A count in digits or words, never zero: `0 blocking findings` is no pass.
const COUNT =
  "(?:[1-9]\\d*|one|two|three|four|five|six|seven|eight|nine|ten)(?:\\s+[a-z-]+)?";
const VERDICT = new RegExp(
  `^verdict\\s*:?\\s*(pass(?:ed)?|fail(?:ed)?|unknown|no findings|\\d+\\s+findings?|${COUNT}\\s+findings?|i found\\s+${COUNT}\\s+(?:findings?|issues?))\\b`,
  "i",
);
const BARE_HEADING = /^#+\s*verdict\s*:?$/i;
const FINDING = /^[-*]\s+(?:\[(blocking|minor)\]\s*)?(.+)$/i;

// When a counted verdict line passes (ADR 0212). In doubt it fails: the
// reviewer now writes `Verdict: pass|fail`, so this covers older wordings.
const NONE_BLOCKS =
  /\b(?:nothing|none|neither) (?:blocks?(?: the)? merg|blocking\b)/;
const ONE_DOES_NOT_BLOCK =
  /^verdict\s*:?\s*(?:i found )?(?:1|one)\b.*\b(?:(?:does not|doesn['’]t) block(?: the)? merg|not blocking\b)/;
const QUALIFIED =
  /(?:merg(?:e|ing)|blocking),? (?:but|alone|unless|on (?:its|their) own|by (?:itself|themselves))\b/;
const ASKS_FOR_WORK =
  /\b(?:should|must|until|recommend\w*|worth|please|address|settle|i['’]d|i would|before (?:the )?merg\w*|merge (?:after|once)|after fix\w*|need(?:s|ed)? (?:fixing|a fix|to be)|to be fixed|fix(?:ing)? (?:it|them|this|these|both|the|that|one|findings?|\d))\b/;
const NEGATED_BLOCK =
  /\b(?:nothing|none|neither|not|doesn['’]t|don['’]t|non)(?:[ -][a-z]+){0,3}?[ -]block\w*/g;

// The paragraph under the verdict line can still ask for a fix before merging.
const FIX_FIRST = /\bfix\w*\b[^.]*\bbefore (?:the )?merg/i;

/** Whether a verdict line says plainly that nothing has to be done first. */
function clears(line: string, next: string): boolean {
  const text = line.toLowerCase();
  return (
    !FIX_FIRST.test(next) &&
    (NONE_BLOCKS.test(text) || ONE_DOES_NOT_BLOCK.test(text)) &&
    !QUALIFIED.test(text) &&
    !ASKS_FOR_WORK.test(text) &&
    !text.replace(NEGATED_BLOCK, "").includes("block")
  );
}

/** A line without its markdown marks: emphasis, then heading or list marks. */
function plain(line: string): string {
  return line
    .replace(/[*`_]/g, "")
    .trim()
    .replace(/^(?:(?:#+|[-+]|\d+[.)])\s+)+/, "");
}

/**
 * The verdict and findings of a verifier's result. The verdict line is the
 * first one that starts with `Verdict` once markdown marks are off:
 * `Verdict: pass|fail|unknown`, or the older `no findings` / `N findings`,
 * which read as pass / fail. `N findings` passes when the same line says none
 * blocks and asks for no work, and no item is tagged `[blocking]`. Under a
 * `## Verdict` heading with no value, the value is the next line. When any
 * list item carries `[blocking]` or
 * `[minor]`, the findings are those tagged items, wherever they are, so the
 * evidence lists a verifier adds below (criteria met, commands run) are not
 * findings. Otherwise they are the first run of list items after the verdict.
 * An untagged finding is blocking, unless the verdict is pass: a pass has no
 * blocking findings by definition.
 */
export function parseVerdict(result: string | undefined): {
  verdict: Verdict;
  findings: Finding[];
} {
  const lines = (result ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  let at = lines.findIndex((l) => /^verdict\b/i.test(plain(l)));
  let line = plain(lines[at] ?? "");
  if (BARE_HEADING.test((lines[at] ?? "").replace(/[*`_]/g, ""))) {
    at += 1;
    line = `verdict ${plain(lines[at] ?? "")}`;
  }
  const m = VERDICT.exec(line);
  if (!m) return { verdict: "unknown", findings: [] };
  const word = (m[1] as string).toLowerCase();
  const items = lines.slice(at + 1).map((l) => FINDING.exec(l));
  // Tagged findings count wherever they are, before the verdict line too.
  const tagged = lines
    .filter((_, i) => i !== at)
    .map((l) => FINDING.exec(l))
    .filter((f) => f?.[1] !== undefined);
  const blocker = tagged.some((f) => f?.[1]?.toLowerCase() === "blocking");
  const verdict: Verdict = word.startsWith("pass")
    ? "pass"
    : word === "unknown"
      ? "unknown"
      : word.startsWith("fail")
        ? "fail"
        : word === "no findings" ||
            /^0\s/.test(word) ||
            (!blocker && clears(line, lines[at + 1] ?? ""))
          ? "pass"
          : "fail";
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
