// @vitest-environment node
import { describe, expect, expectTypeOf, it } from "vitest";
import * as artistProfileModule from "@/lib/content/artist-profile";
import * as lookbookModule from "@/lib/content/lookbook";
import * as servicesModule from "@/lib/content/services";
import * as testimonialsModule from "@/lib/content/testimonials";
import type { ArtistProfile } from "@/lib/validation/artist-profile";
import type { LookbookItem } from "@/lib/validation/lookbook-item";
import type { Service } from "@/lib/validation/service";
import type { Testimonial } from "@/lib/validation/testimonial";
import {
  EXCLUDED_ROOT_DIRECTORIES,
  SERVER_ONLY_EXCEPTIONS,
  TASKS_FILE,
  formatViolation,
  nodeFsAccess,
  runTier1Scan,
  scanFileText,
  type Tier1ScanResult,
} from "./support/tier1-scan";

/*
 * Task 14.1, stage 2: runs the shared Tier_1_Scan over the real Nail Up
 * workspace and asserts the Public_Page_DAL signatures (Requirement 1.1).
 *
 * The detectors live only in tests/support/tier1-scan.ts; this file adds none.
 * The scan uses the approved exclusions recorded in the Task 14.1 decision
 * note and fails closed on unreadable files, unlistable directories,
 * symbolic links (including Windows junctions) and unsupported entries.
 * Diagnostics give the check, path, line and a fixed reason only.
 *
 * Requirement 2.18 stays open: the seed check is an interim line scanner, not
 * a verified TOML parser.
 */

let cached: Tier1ScanResult | undefined;

/** The real-workspace scan, run once per test file. */
function realScan(): Tier1ScanResult {
  cached ??= runTier1Scan({ fs: nodeFsAccess(process.cwd()) });
  return cached;
}

/** The spec documents that must be readable as text (including the five PowerShell could not read). */
const SPEC_DOCUMENTS = ["nail-up-foundation", "nail-up-homepage", "nail-up-public-pages", "nail-up-supabase-foundation"].flatMap(
  (spec) => ["design.md", "requirements.md", "tasks.md"].map((name) => `.kiro/specs/${spec}/${name}`),
);

describe("Tier_1_Scan over the real workspace", () => {
  it("has healthy detectors", () => {
    expect(realScan().detectorHealth.map(formatViolation)).toEqual([]);
  });

  it("finds no Tier 1 violation, unreadable file, unlistable directory, symbolic link or unsupported entry", () => {
    expect(realScan().violations.map(formatViolation)).toEqual([]);
  });

  it("reads every spec document, package.json and the required tasks.md as text", () => {
    const scanned = new Set(realScan().scannedFiles);
    const required = ["package.json", TASKS_FILE, ...SPEC_DOCUMENTS];
    expect(required.filter((path) => !scanned.has(path))).toEqual([]);
  });

  it("applies only the approved exclusions", () => {
    const unexpected = realScan().excluded.filter(({ path, reason }) => {
      const name = path.slice(path.lastIndexOf("/") + 1);
      if (reason === "excluded directory (never listed)") return !EXCLUDED_ROOT_DIRECTORIES.includes(path);
      if (reason === "environment file (never opened)") return !(name === ".env" || name.startsWith(".env."));
      if (reason === "secret file (never opened)") return !name.startsWith("secret");
      return reason !== "binary content (not text)";
    });
    expect(unexpected).toEqual([]);
  });

  it("keeps the two named server-only exceptions and applies the rule to every other server module", () => {
    const fs = nodeFsAccess(process.cwd());
    const scanned = realScan().scannedFiles;
    for (const path of SERVER_ONLY_EXCEPTIONS) {
      expect(scanned).toContain(path);
      const read = fs.readText(path);
      expect(read.ok).toBe(true);
      if (read.ok) expect(scanFileText(path, read.text).map(formatViolation)).toEqual([]);
    }
    const serverModules = scanned.filter(
      (p) => /^lib\/(?:db|auth|services)\//.test(p) && /\.(?:ts|tsx)$/.test(p) && !SERVER_ONLY_EXCEPTIONS.includes(p),
    );
    expect(serverModules.length).toBeGreaterThan(0);
    for (const path of serverModules) {
      const read = fs.readText(path);
      expect(read.ok).toBe(true);
      // Stripping the import must make the same detector fail, so the rule is
      // genuinely applied to every non-exempt server module.
      if (read.ok) {
        const withoutImport = read.text.replace(/^\s*import\s+(['"])server-only\1\s*;?\s*$/m, "");
        expect(scanFileText(path, withoutImport).map((v) => v.check)).toContain("missing-server-only");
      }
    }
  });
});

describe("Public_Page_DAL signatures are unchanged (Requirement 1.1)", () => {
  it("keeps each function's exact type", () => {
    expectTypeOf(servicesModule.getServices).toEqualTypeOf<() => Promise<readonly Service[]>>();
    expectTypeOf(lookbookModule.getLookbookItems).toEqualTypeOf<() => Promise<readonly LookbookItem[]>>();
    expectTypeOf(testimonialsModule.getTestimonials).toEqualTypeOf<() => Promise<readonly Testimonial[]>>();
    expectTypeOf(artistProfileModule.getArtistProfile).toEqualTypeOf<() => Promise<ArtistProfile>>();
  });

  it("exports exactly one data-access function from each module", () => {
    expect(Object.keys(servicesModule)).toEqual(["getServices"]);
    expect(Object.keys(lookbookModule)).toEqual(["getLookbookItems"]);
    expect(Object.keys(testimonialsModule)).toEqual(["getTestimonials"]);
    expect(Object.keys(artistProfileModule)).toEqual(["getArtistProfile"]);
    for (const fn of [
      servicesModule.getServices,
      lookbookModule.getLookbookItems,
      testimonialsModule.getTestimonials,
      artistProfileModule.getArtistProfile,
    ]) {
      expect(typeof fn).toBe("function");
      expect(fn.length).toBe(0);
    }
  });
});
