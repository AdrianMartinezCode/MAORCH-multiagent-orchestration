import { describe, expect, it } from "vitest";
import { scanOutgoing } from "../src/core/domain/worktree-sweep.ts";

// The secrets a push must not carry (docs/plan/worktree-sweep/spec.md).

const open = { isPrivate: false, otherRepos: [] as string[] };

const commit = (added: string[]) => ({
  sha: "c1",
  message: "fix: x",
  paths: ["src/a.ts"],
  added,
});

/** `length` characters of `alphabet`, repeated. */
const take = (alphabet: string, length: number) =>
  alphabet.repeat(Math.ceil(length / alphabet.length)).slice(0, length);
const alnum = (length: number) => take("aB3dE5gH7j", length);
const letters = (length: number) => take("aBcDeFgHiJ", length);
const hex = (length: number) => take("0123456789abcdef", length);
const base64 = (length: number) => take("aB3/dE5+gH", length);

// Every value is built by concatenation, so this file holds no literal secret.
const quoted = (value: string) => ({ value, line: `const x = "${value}";` });
const assigned = (name: string, value: string) => ({
  value,
  line: name + value,
});

describe("a secret in an added line", () => {
  it.each([
    ["a Stripe live secret key", quoted("sk_" + "live_" + alnum(24))],
    ["a Stripe live restricted key", quoted("rk_" + "live_" + alnum(24))],
    ["a Stripe test secret key", quoted("sk_" + "test_" + alnum(24))],
    ["a Stripe webhook secret", quoted("whsec_" + alnum(32))],
    ["a SendGrid key", quoted("SG." + alnum(22) + "." + alnum(43))],
    ["a Google OAuth client secret", quoted("GOCSPX-" + alnum(28))],
    ["a Google access token", quoted("ya29." + alnum(40))],
    [
      "a Slack app token",
      quoted("xapp-" + "1-A1B2C3D4E5-1234567890123-" + hex(64)),
    ],
    [
      "a Slack webhook",
      quoted(
        "https://hooks.slack.com/" +
          "services/T01ABCDEF/B01ABCDEF/" +
          alnum(24),
      ),
    ],
    [
      "a Discord webhook",
      quoted(
        "https://discord.com/api/" + "webhooks/123456789012345678/" + alnum(68),
      ),
    ],
    ["a Hugging Face token", quoted("hf_" + letters(34))],
    ["a PyPI token", quoted("pypi-" + "AgEIcHlwaS5vcmc" + alnum(60))],
    ["a Telegram bot token", quoted("123456789:" + "AA" + alnum(33))],
    ["a DigitalOcean token", quoted("dop_v1_" + hex(64))],
    ["a Shopify token", quoted("shpat_" + hex(32))],
    [
      "an AWS secret access key",
      assigned("aws_secret_access_key = ", base64(40)),
    ],
    ["an Azure account key", assigned("AccountKey=", base64(86) + "==")],
    [
      "a JWT",
      quoted("eyJ" + alnum(20) + "." + ("eyJ" + alnum(30)) + "." + alnum(43)),
    ],
  ])("stops %s without quoting it", (_name, { value, line }) => {
    const reason = scanOutgoing([commit([line])], open);
    expect(reason).toEqual(expect.any(String));
    expect(reason).not.toContain(value);
  });

  it("lets look-alikes through", () => {
    const harmless = commit([
      "task_live_" + alnum(24),
      "the sk_live_ prefix",
      "const hf_model = 1",
      "aws_secret_access_key = process.env.KEY",
      "https://hooks.slack.com/services/...",
    ]);
    expect(scanOutgoing([harmless], open)).toBeNull();
  });
});
