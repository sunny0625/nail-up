import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";

/*
 * Config-shape test for the /contact CSP header (task 17.11; design: "Approved
 * CSP safeguard"; traced to Requirements 8.16 and 12.7 as defence in depth,
 * and 13.13). It imports the real default export of next.config.ts and checks
 * design items (a) to (d). Design item (e) is replaced, as task 17.11 states,
 * by a check that the baseline trailingSlash setting is preserved: the
 * Baseline Record (task 1) found it "not set".
 *
 * This proves the configuration shape only. It does not prove that Next.js
 * delivers the header, that Vercel or a CDN keeps it, or that a browser
 * enforces it; those are checked by curl in task 17.16 and Manual QA 7.
 */

const CSP_KEY = "content-security-policy";
const WIDENED_SOURCES = ["/:path*", "/(.*)", "/contact/:path*"];

async function headerEntries() {
  expect(typeof nextConfig.headers).toBe("function");
  return (await nextConfig.headers?.()) ?? [];
}

describe("next.config.ts /contact CSP header", () => {
  it("(a) has exactly one entry whose source is /contact", async () => {
    const entries = await headerEntries();
    expect(entries.filter((entry) => entry.source === "/contact")).toHaveLength(1);
  });

  it("(b) sets exactly one header on /contact: Content-Security-Policy: form-action 'none'", async () => {
    const entry = (await headerEntries()).find((candidate) => candidate.source === "/contact");
    expect(entry?.headers).toEqual([{ key: "Content-Security-Policy", value: "form-action 'none'" }]);
  });

  it("(c) no other entry sets a CSP header, and no entry widens the source", async () => {
    const entries = await headerEntries();
    const others = entries.filter((entry) => entry.source !== "/contact");
    for (const entry of others) {
      expect(entry.headers.some((header) => header.key.toLowerCase() === CSP_KEY)).toBe(false);
    }
    for (const entry of entries) {
      expect(WIDENED_SOURCES).not.toContain(entry.source);
    }
  });

  it("(d) the /contact entry has no has, missing, basePath or locale option", async () => {
    const entry = (await headerEntries()).find((candidate) => candidate.source === "/contact");
    expect(entry).toBeDefined();
    for (const option of ["has", "missing", "basePath", "locale"]) {
      expect(Object.hasOwn(entry ?? {}, option)).toBe(false);
    }
  });

  it("keeps the baseline trailingSlash setting: not set", () => {
    expect(Object.hasOwn(nextConfig, "trailingSlash")).toBe(false);
  });
});
