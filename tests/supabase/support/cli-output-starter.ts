import { spawn, type ChildProcessByStdio } from "node:child_process";
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink } from "node:fs/promises";
import { arch as osArch, platform as osPlatform, tmpdir } from "node:os";
import { dirname, isAbsolute, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Readable } from "node:stream";
import { APPROVED_PROJECT_ALLOWLIST } from "../../fixtures/approved-project-allowlist";
import { adapterFailure, type AdapterFailCode, type AdapterOutcome } from "./cli-output-adapter";
import {
  APPROVED_CA_PATH,
  isApprovedCaPath,
  verifyApprovedCaFile,
  type CaPreflightVerifier,
} from "./cli-ca-preflight";
export { isApprovedCaPath } from "./cli-ca-preflight";
import {
  captureChildOutputWith,
  type CaptureChild,
  type CaptureReadable,
} from "./cli-output-capture";
import { extractCliOutput } from "./cli-output-extractor";

const CLI_VERSION = "3.8.0";
const NATIVE_PACKAGE = "@supabase/cli-darwin-arm64";
const CLI_RESOLVED = "https://registry.npmjs.org/supabase/-/supabase-3.8.0.tgz";
const CLI_INTEGRITY = "sha512-vn7R4bNzeyVPfnFHEGx6oGkOxUwCD/A1Pt6pPyYkRDTgHK1vVK6PjRUFKwx7CHmUAn1CTuniZPMwOKspXWlVdg==";
const NATIVE_INTEGRITY = "sha512-SiZPq584JZOPQK4NEK0KPlajuaI4xnIyIkGyKK6ZGPs7VPpr2Yy2XSSlRqSSanY+GbLHXQmHpC+hcGzXFQnerw==";
const NATIVE_RESOLVED =
  "https://registry.npmjs.org/@supabase/cli-darwin-arm64/-/cli-darwin-arm64-3.8.0.tgz";
const MAX_CONNECTION_URL_LENGTH = 4096;
const EXPECTED_PENDING_MIGRATIONS = Object.freeze(["20261229135531"]);
const EXPECTED_MIGRATION_FILES = Object.freeze([
  "20261229135531_private_schema_and_helpers.sql",
]);
const EXPECTED_MIGRATION_TIME = "2026-12-29 13:55:31";
const MIGRATION_2_VERSIONS = Object.freeze(["20261229135531", "20270101131605"]);
const MIGRATION_2_FILES = Object.freeze([
  "20261229135531_private_schema_and_helpers.sql",
  "20270101131605_admin_registry_and_is_admin.sql",
]);
type MigrationSpec = {
  readonly versions: readonly string[];
  readonly files: readonly string[];
  readonly pendingVersions: readonly string[];
};
const MIGRATION_1_SPEC: MigrationSpec = Object.freeze({
  versions: EXPECTED_PENDING_MIGRATIONS,
  files: EXPECTED_MIGRATION_FILES,
  pendingVersions: EXPECTED_PENDING_MIGRATIONS,
});
const MIGRATION_2_SPEC: MigrationSpec = Object.freeze({
  versions: MIGRATION_2_VERSIONS,
  files: MIGRATION_2_FILES,
  pendingVersions: Object.freeze(["20270101131605"]),
});
const ALLOWED_CONNECTION_QUERY_PARAMETERS = new Set([
  "sslmode",
  "sslrootcert",
  "application_name",
  "connect_timeout",
]);
const MIGRATION_FILE = /^(\d{14})_[a-z0-9_]+\.sql$/;
type TargetValidationFailureCode = Extract<
  AdapterFailCode,
  | "target-url"
  | "target-config"
  | "target-scheme"
  | "target-host"
  | "target-port"
  | "target-database"
  | "target-credentials"
  | "target-query"
  | "target-sslmode"
  | "target-ca"
>;
const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const PROJECT_MIGRATIONS = join(REPOSITORY_ROOT, "supabase", "migrations");
const TARGET = APPROVED_PROJECT_ALLOWLIST.find((project) => project.name === "nail-up-dev");
const TARGET_ANNOUNCEMENT =
  TARGET === undefined ? undefined : `Target: custom Postgres (${TARGET.databaseHost}:5432)`;

export type StarterSpawnOptions = {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string>>;
  readonly shell: false;
  readonly stdio: readonly ["ignore", "pipe", "pipe"];
  readonly windowsHide: true;
};

export type StarterSpawn = (
  executable: string,
  args: readonly string[],
  options: StarterSpawnOptions,
) => CaptureChild;

export type PinnedCliBinaryResolver = () => Promise<string>;

async function prepareIsolatedWorkspace(root: string, migrationDirectory: string): Promise<string> {
  const supabaseDirectory = join(root, "supabase");
  const temporaryDirectory = join(root, "tmp");
  await Promise.all([
    mkdir(supabaseDirectory, { mode: 0o700 }),
    mkdir(temporaryDirectory, { mode: 0o700 }),
  ]);
  await symlink(migrationDirectory, join(supabaseDirectory, "migrations"), "dir");
  return temporaryDirectory;
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown, expected: readonly string[]): boolean {
  return (
    Array.isArray(value) &&
    value.length === expected.length &&
    value.every((item, index) => item === expected[index])
  );
}

/** Returns true only for the exact absolute package-binary path. */
export function isPinnedExecutablePath(expected: string, actual: string): boolean {
  return (
    isAbsolute(expected) &&
    isAbsolute(actual) &&
    normalize(expected) === normalize(actual)
  );
}

function isMigrationVersionArray(value: unknown): value is string[] {
  if (!Array.isArray(value)) return false;
  const versions: string[] = value;
  return (
    versions.every((version) => typeof version === "string" && /^\d{14}$/.test(version)) &&
    new Set(versions).size === versions.length
  );
}

export function matchesExpectedMigrationVersions(actual: unknown, expected: unknown): boolean {
  if (!isMigrationVersionArray(actual) || !isMigrationVersionArray(expected)) return false;
  const expectedVersions = new Set(expected);
  return (
    actual.length === expected.length &&
    actual.every((version) => expectedVersions.has(version))
  );
}

export async function hasExpectedMigrationInventoryAt(
  migrationDirectory: string,
  expectedVersions: readonly string[],
  expectedSqlFiles?: readonly string[],
): Promise<boolean> {
  let names: string[];
  try {
    const directoryMetadata = await lstat(migrationDirectory);
    const directoryRealPath = await realpath(migrationDirectory);
    if (
      !directoryMetadata.isDirectory() ||
      directoryMetadata.isSymbolicLink() ||
      resolve(migrationDirectory) !== directoryRealPath
    ) {
      return false;
    }
    names = await readdir(migrationDirectory);
  } catch {
    return false;
  }

  const versions: string[] = [];
  const sqlFiles: string[] = [];
  for (const name of names) {
    const migrationPath = join(migrationDirectory, name);
    try {
      const metadata = await lstat(migrationPath);
      const migrationRealPath = await realpath(migrationPath);
      if (
        !metadata.isFile() ||
        metadata.isSymbolicLink() ||
        resolve(migrationPath) !== migrationRealPath
      ) {
        return false;
      }
    } catch {
      return false;
    }
    if (!name.endsWith(".sql")) continue;
    const match = MIGRATION_FILE.exec(name);
    if (match === null) return false;
    versions.push(match[1]);
    sqlFiles.push(name);
  }
  if (
    expectedSqlFiles !== undefined &&
    (sqlFiles.length !== expectedSqlFiles.length ||
      expectedSqlFiles.some((name) => !sqlFiles.includes(name)))
  ) {
    return false;
  }
  return matchesExpectedMigrationVersions(versions, expectedVersions);
}

async function hasExpectedLocalMigrationInventory(migrationDirectory: string): Promise<boolean> {
  return hasExpectedMigrationInventoryAt(migrationDirectory, EXPECTED_PENDING_MIGRATIONS);
}

async function hasExpectedLocalApplyMigrationInventory(migrationDirectory: string): Promise<boolean> {
  return hasExpectedMigrationInventoryAt(
    migrationDirectory,
    EXPECTED_PENDING_MIGRATIONS,
    EXPECTED_MIGRATION_FILES,
  );
}

async function hasExpectedMigration2Inventory(migrationDirectory: string): Promise<boolean> {
  return hasExpectedMigrationInventoryAt(
    migrationDirectory,
    MIGRATION_2_VERSIONS,
    MIGRATION_2_FILES,
  );
}

/**
 * Resolves the installed Darwin arm64 binary only after matching the package
 * metadata to the exact root dependency and lockfile record. It never uses
 * PATH, the npm shim, or SUPABASE_CLI_BINARY_OVERRIDE.
 */
export async function resolvePinnedSupabaseCliBinary(): Promise<string> {
  if (osPlatform() !== "darwin" || osArch() !== "arm64") {
    throw new Error("unsupported-platform");
  }

  const packageJsonPath = join(REPOSITORY_ROOT, "package.json");
  const lockPath = join(REPOSITORY_ROOT, "package-lock.json");
  const nativePackagePath = join(REPOSITORY_ROOT, "node_modules", NATIVE_PACKAGE);
  const nativeMetadataPath = join(nativePackagePath, "package.json");
  const expectedBinary = join(nativePackagePath, "bin", "supabase");

  const [rootPackageText, lockText, nativePackageText] = await Promise.all([
    readFile(packageJsonPath, "utf8"),
    readFile(lockPath, "utf8"),
    readFile(nativeMetadataPath, "utf8"),
  ]);
  const rootPackage: unknown = JSON.parse(rootPackageText);
  const lock: unknown = JSON.parse(lockText);
  const nativePackage: unknown = JSON.parse(nativePackageText);

  if (!isRecord(rootPackage) || !isRecord(rootPackage.devDependencies)) {
    throw new Error("invalid-root-package");
  }
  if (rootPackage.devDependencies.supabase !== CLI_VERSION) {
    throw new Error("unapproved-cli-version");
  }
  if (!isRecord(nativePackage) || nativePackage.name !== NATIVE_PACKAGE || nativePackage.version !== CLI_VERSION) {
    throw new Error("unapproved-native-package");
  }
  if (!isRecord(lock) || lock.lockfileVersion !== 3 || !isRecord(lock.packages)) {
    throw new Error("invalid-lockfile");
  }

  const lockedCli = lock.packages["node_modules/supabase"];
  const lockedNative = lock.packages[`node_modules/${NATIVE_PACKAGE}`];
  if (
    !isRecord(lockedCli) ||
    lockedCli.version !== CLI_VERSION ||
    lockedCli.resolved !== CLI_RESOLVED ||
    lockedCli.integrity !== CLI_INTEGRITY ||
    !isRecord(lockedCli.optionalDependencies)
  ) {
    throw new Error("unapproved-cli-lock-entry");
  }
  if (lockedCli.optionalDependencies[NATIVE_PACKAGE] !== CLI_VERSION) {
    throw new Error("unapproved-native-dependency");
  }
  if (
    !isRecord(lockedNative) ||
    lockedNative.version !== CLI_VERSION ||
    lockedNative.resolved !== NATIVE_RESOLVED ||
    lockedNative.integrity !== NATIVE_INTEGRITY ||
    !isStringArray(lockedNative.os, ["darwin"]) ||
    !isStringArray(lockedNative.cpu, ["arm64"])
  ) {
    throw new Error("unapproved-native-lock-entry");
  }

  const [packageMetadata, binaryMetadata, packageRealPath, binaryRealPath] = await Promise.all([
    lstat(nativePackagePath),
    lstat(expectedBinary),
    realpath(nativePackagePath),
    realpath(expectedBinary),
  ]);
  const expectedPackagePath = resolve(REPOSITORY_ROOT, "node_modules", NATIVE_PACKAGE);

  if (
    !packageMetadata.isDirectory() ||
    packageMetadata.isSymbolicLink() ||
    !binaryMetadata.isFile() ||
    binaryMetadata.isSymbolicLink() ||
    (binaryMetadata.mode & 0o111) === 0 ||
    !isPinnedExecutablePath(expectedPackagePath, packageRealPath) ||
    !isPinnedExecutablePath(expectedBinary, binaryRealPath)
  ) {
    throw new Error("unapproved-binary-path");
  }

  return expectedBinary;
}

function validPercentEncodedCredential(value: string): boolean {
  try {
    return !/[\u0000-\u001f\u007f]/.test(decodeURIComponent(value));
  } catch {
    return false;
  }
}

function connectionQueryFailureCode(url: URL, value: string): TargetValidationFailureCode | undefined {
  if (value.includes("#") || url.hash !== "") return "target-query";

  const queryStart = value.indexOf("?");
  const rawQuery = queryStart === -1 ? "" : value.slice(queryStart + 1);
  if (rawQuery !== "" && rawQuery.split("&").some((entry) => entry.length === 0)) {
    return "target-query";
  }

  const queryEntries = [...url.searchParams.entries()];
  const queryNames = queryEntries.map(([name]) => name);
  if (
    queryNames.some((name) => !ALLOWED_CONNECTION_QUERY_PARAMETERS.has(name)) ||
    new Set(queryNames).size !== queryNames.length
  ) {
    return "target-query";
  }

  const applicationNames = url.searchParams.getAll("application_name");
  if (applicationNames.some((name) => !/^[\x20-\x7e]{1,63}$/.test(name))) {
    return "target-query";
  }
  const connectTimeouts = url.searchParams.getAll("connect_timeout");
  if (connectTimeouts.some((timeout) => !/^(?:[1-9]|[1-5]\d|60)$/.test(timeout))) {
    return "target-query";
  }
  return undefined;
}

type PreparedConnectionUrl =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly code: TargetValidationFailureCode };

function prepareConnectionUrl(value: unknown): PreparedConnectionUrl {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_CONNECTION_URL_LENGTH ||
    /[\u0000-\u0020\u007f]/.test(value)
  ) {
    return { ok: false, code: "target-url" };
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, code: "target-url" };
  }

  const queryFailure = connectionQueryFailureCode(url, value);
  if (queryFailure !== undefined) return { ok: false, code: queryFailure };

  const query = new URLSearchParams();
  query.set("sslmode", "verify-full");
  query.set("sslrootcert", APPROVED_CA_PATH);
  const applicationName = url.searchParams.get("application_name");
  const connectTimeout = url.searchParams.get("connect_timeout");
  if (applicationName !== null) query.set("application_name", applicationName);
  if (connectTimeout !== null) query.set("connect_timeout", connectTimeout);

  const queryStart = value.indexOf("?");
  const originalUrlWithoutQuery = queryStart === -1 ? value : value.slice(0, queryStart);
  return { ok: true, value: `${originalUrlWithoutQuery}?${query.toString()}` };
}

function connectionUrlFailureCode(value: unknown): TargetValidationFailureCode | undefined {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_CONNECTION_URL_LENGTH ||
    /[\u0000-\u0020\u007f]/.test(value)
  ) {
    return "target-url";
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "target-url";
  }

  if (TARGET === undefined) return "target-config";
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") return "target-scheme";
  if (url.hostname !== TARGET.databaseHost) return "target-host";
  if (url.port !== "" && url.port !== "5432") return "target-port";
  if (url.pathname !== "/postgres") return "target-database";
  if (
    url.username.length === 0 ||
    url.password.length === 0 ||
    !validPercentEncodedCredential(url.username) ||
    !validPercentEncodedCredential(url.password)
  ) {
    return "target-credentials";
  }
  const queryFailure = connectionQueryFailureCode(url, value);
  if (queryFailure !== undefined) return queryFailure;

  if (url.searchParams.getAll("sslmode").length !== 1 || url.searchParams.get("sslmode") !== "verify-full") {
    return "target-sslmode";
  }
  if (url.searchParams.getAll("sslrootcert").length !== 1 || !isApprovedCaPath(url.searchParams.get("sslrootcert"))) {
    return "target-ca";
  }
  return undefined;
}

function extractDryRunOutput(
  result: Parameters<typeof extractCliOutput>[0],
  spec: MigrationSpec = MIGRATION_1_SPEC,
): ReturnType<typeof extractCliOutput> {
  if (result.exitCode !== 0) return extractCliOutput(result);

  let stderr = result.stderr;
  if (TARGET_ANNOUNCEMENT !== undefined) {
    const lines = stderr.split("\n");
    const targetLineIndexes = lines.flatMap((line, index) =>
      line === TARGET_ANNOUNCEMENT ? [index] : [],
    );
    if (targetLineIndexes.length > 1) {
      return { ok: false, reason: "stderr-unrecognised" };
    }
    if (targetLineIndexes.length === 1) {
      lines.splice(targetLineIndexes[0]!, 1);
      stderr = lines.join("\n");
    }
  }

  const extracted = extractCliOutput({ ...result, stderr });
  if (
    extracted.ok &&
    extracted.outcome === "DRY_RUN_NO_PENDING"
  ) {
    return extracted;
  }
  if (
    !extracted.ok ||
    extracted.outcome !== "DRY_RUN_PENDING" ||
    !matchesExpectedMigrationVersions(extracted.versions, spec.pendingVersions)
  ) {
    return extracted.ok ? { ok: false, reason: "output-withheld" } : extracted;
  }
  return extracted;
}

function extractApplyOutput(
  result: Parameters<typeof extractCliOutput>[0],
  spec: MigrationSpec = MIGRATION_1_SPEC,
): ReturnType<typeof extractCliOutput> {
  if (result.exitCode !== 0) return extractCliOutput(result);
  if (result.stdout !== "Finished supabase db push.\n") {
    return { ok: false, reason: "stdout-unrecognised" };
  }
  if (TARGET_ANNOUNCEMENT === undefined || TARGET === undefined) {
    return { ok: false, reason: "stderr-unrecognised" };
  }

  const lines = result.stderr.split("\n");
  if (lines.pop() !== "") return { ok: false, reason: "stderr-unrecognised" };
  const expectedConsent =
    `Confirmed by --yes: Apply 1 migration on custom Postgres (${TARGET.databaseHost}:5432)`;
  const expectedApplyLine = `Applying migration ${spec.files[spec.files.length - 1]}...`;
  if (
    lines.length !== 3 ||
    lines[0] !== TARGET_ANNOUNCEMENT ||
    lines[1] !== expectedConsent ||
    lines[2] !== expectedApplyLine
  ) {
    return { ok: false, reason: "stderr-unrecognised" };
  }

  const extracted = extractCliOutput({
    ...result,
    stderr: `${lines[1]}\n${lines[2]}\n`,
  });
  if (!extracted.ok) return extracted;
  if (
    extracted.outcome !== "FINISHED" ||
    !matchesExpectedMigrationVersions(extracted.versions, [spec.versions[spec.versions.length - 1]!])
  ) {
    return { ok: false, reason: "output-withheld" };
  }
  return extracted;
}

function extractMigrationHistoryOutput(
  result: Parameters<typeof extractCliOutput>[0],
  spec: MigrationSpec = MIGRATION_1_SPEC,
): ReturnType<typeof extractCliOutput> {
  if (result.exitCode !== 0) return extractCliOutput(result);
  if (TARGET_ANNOUNCEMENT === undefined || TARGET === undefined) {
    return { ok: false, reason: "stderr-unrecognised" };
  }
  if (result.stderr !== `${TARGET_ANNOUNCEMENT}\n`) {
    return { ok: false, reason: "stderr-unrecognised" };
  }
  if (!result.stdout.endsWith("\n") || result.stdout.slice(0, -1).includes("\n")) {
    return { ok: false, reason: "stdout-unrecognised" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(result.stdout.slice(0, -1));
  } catch {
    return { ok: false, reason: "stdout-unrecognised" };
  }
  if (
    !isRecord(parsed) ||
    !hasExactKeys(parsed, ["message", "migrations", "target"]) ||
    parsed.message !== "Migrations listed" ||
    !isRecord(parsed.target) ||
    !hasExactKeys(parsed.target, ["host", "kind", "port"]) ||
    parsed.target.kind !== "db-url" ||
    parsed.target.host !== TARGET.databaseHost ||
    parsed.target.port !== 5432 ||
    !Array.isArray(parsed.migrations) ||
    parsed.migrations.length !== spec.versions.length
  ) {
    return { ok: false, reason: "stdout-unrecognised" };
  }

  for (let index = 0; index < spec.versions.length; index += 1) {
    const row: unknown = parsed.migrations[index];
    if (
      !isRecord(row) ||
      !hasExactKeys(row, ["local", "remote", "time"]) ||
      row.local !== spec.versions[index] ||
      row.remote !== spec.versions[index] ||
      typeof row.time !== "string" ||
      !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(row.time) ||
      (spec === MIGRATION_1_SPEC && row.time !== EXPECTED_MIGRATION_TIME)
    ) {
      return { ok: false, reason: "output-withheld" };
    }
  }

  const extracted = extractCliOutput({ ...result, stderr: "" });
  if (
    !extracted.ok ||
    extracted.outcome !== "LISTED" ||
    !matchesExpectedMigrationVersions(extracted.versions, spec.versions)
  ) {
    return { ok: false, reason: "output-withheld" };
  }
  return extracted;
}

const EXTRACTOR_FAILURE_REASONS = new Set([
  "nonzero-exit",
  "stdout-unrecognised",
  "stderr-unrecognised",
  "credential-pattern",
  "size-exceeded",
  "parse-error",
  "output-withheld",
]);

function hasExactKeys(value: JsonRecord, expected: readonly string[]): boolean {
  const keys = Object.keys(value).sort();
  return keys.length === expected.length && keys.every((key, index) => key === expected[index]);
}

const APPLY_STARTER_FAILURE_CODES: ReadonlySet<string> = new Set([
  "capture-launch",
  "capture-process",
  "capture-stream",
  "capture-abnormal-exit",
  "capture-output-oversize",
  "capture-unexpected",
  "target-url",
  "target-config",
  "target-scheme",
  "target-host",
  "target-port",
  "target-database",
  "target-credentials",
  "target-query",
  "target-sslmode",
  "target-ca",
  "starter-target",
  "starter-input",
  "starter-runtime",
  "starter-platform",
  "starter-executable",
  "starter-config",
  "starter-ca-preflight",
  "starter-migrations",
  "starter-cleanup",
  "starter-output",
  "unexpected",
]);

/** Allows only a fixed, redacted result for the dedicated migration apply path. */
export function normalizeNailUpDevApplyOutcome(value: unknown): AdapterOutcome {
  const failure = adapterFailure("starter-output");
  if (!isRecord(value) || typeof value.line !== "string") return failure;

  const failureMatch = /^ADAPTER_RESULT fail:([a-z0-9-]+)$/.exec(value.line);
  if (
    value.ok === false &&
    value.exit === 1 &&
    !/[\r\n]/.test(value.line) &&
    failureMatch !== null &&
    APPLY_STARTER_FAILURE_CODES.has(failureMatch[1]!)
  ) {
    return { ok: false, line: value.line, exit: 1 };
  }

  let result: unknown;
  try {
    result = JSON.parse(value.line);
  } catch {
    return failure;
  }
  if (!isRecord(result)) return failure;

  if (
    value.ok === false &&
    value.exit === 1 &&
    hasExactKeys(result, ["ok", "reason"]) &&
    result.ok === false &&
    typeof result.reason === "string" &&
    EXTRACTOR_FAILURE_REASONS.has(result.reason)
  ) {
    const internalResult = { ok: false, reason: result.reason };
    return value.line === JSON.stringify(internalResult)
      ? { ok: false, line: `ADAPTER_RESULT fail:${result.reason}`, exit: 1 }
      : failure;
  }

  if (
    value.ok !== true ||
    value.exit !== 0 ||
    !hasExactKeys(result, ["ok", "outcome", "unexpected", "versions"]) ||
    result.ok !== true ||
    !isRecord(result.unexpected) ||
    !hasExactKeys(result.unexpected, ["hasExtraMigrations", "hasRoles", "hasSeeds", "hasVault"])
  ) {
    return failure;
  }

  const { hasRoles, hasSeeds, hasVault, hasExtraMigrations } = result.unexpected;
  if (
    hasRoles !== false ||
    hasSeeds !== false ||
    hasVault !== false ||
    hasExtraMigrations !== false
  ) {
    return failure;
  }

  if (result.outcome === "UP_TO_DATE" && isStringArray(result.versions, [])) {
    const internalResult = {
      ok: true,
      outcome: "UP_TO_DATE",
      versions: [],
      unexpected: {
        hasRoles: false,
        hasSeeds: false,
        hasVault: false,
        hasExtraMigrations: false,
      },
    };
    return value.line === JSON.stringify(internalResult)
      ? { ok: false, line: "ADAPTER_RESULT fail:no-pending-migrations", exit: 1 }
      : failure;
  }

  if (
    result.outcome !== "FINISHED" ||
    !isStringArray(result.versions, EXPECTED_PENDING_MIGRATIONS)
  ) {
    return failure;
  }

  const internalResult = {
    ok: true,
    outcome: "FINISHED",
    versions: EXPECTED_PENDING_MIGRATIONS,
    unexpected: { hasRoles, hasSeeds, hasVault, hasExtraMigrations },
  };
  return value.line === JSON.stringify(internalResult)
    ? { ok: true, line: "ADAPTER_RESULT ok:applied:20261229135531", exit: 0 }
    : failure;
}

const HISTORY_STARTER_FAILURE_CODES: ReadonlySet<string> = new Set([
  ...APPLY_STARTER_FAILURE_CODES,
]);

/** Allows only a fixed, redacted result for remote migration-history verification. */
export function normalizeNailUpDevMigrationHistoryOutcome(value: unknown): AdapterOutcome {
  const failure = adapterFailure("starter-output");
  if (!isRecord(value) || typeof value.line !== "string") return failure;

  const failureMatch = /^ADAPTER_RESULT fail:([a-z0-9-]+)$/.exec(value.line);
  if (
    value.ok === false &&
    value.exit === 1 &&
    !/[\r\n]/.test(value.line) &&
    failureMatch !== null &&
    HISTORY_STARTER_FAILURE_CODES.has(failureMatch[1]!)
  ) {
    return { ok: false, line: value.line, exit: 1 };
  }

  let result: unknown;
  try {
    result = JSON.parse(value.line);
  } catch {
    return failure;
  }
  if (
    value.ok === false &&
    value.exit === 1 &&
    isRecord(result) &&
    hasExactKeys(result, ["ok", "reason"]) &&
    result.ok === false &&
    typeof result.reason === "string" &&
    EXTRACTOR_FAILURE_REASONS.has(result.reason)
  ) {
    const internalFailure = { ok: false, reason: result.reason };
    return value.line === JSON.stringify(internalFailure)
      ? { ok: false, line: `ADAPTER_RESULT fail:${result.reason}`, exit: 1 }
      : failure;
  }
  if (
    value.ok !== true ||
    value.exit !== 0 ||
    !isRecord(result) ||
    !hasExactKeys(result, ["ok", "outcome", "unexpected", "versions"]) ||
    result.ok !== true ||
    result.outcome !== "LISTED" ||
    !isStringArray(result.versions, EXPECTED_PENDING_MIGRATIONS) ||
    !isRecord(result.unexpected) ||
    !hasExactKeys(result.unexpected, ["hasExtraMigrations", "hasRoles", "hasSeeds", "hasVault"]) ||
    result.unexpected.hasExtraMigrations !== false ||
    result.unexpected.hasRoles !== false ||
    result.unexpected.hasSeeds !== false ||
    result.unexpected.hasVault !== false
  ) {
    return failure;
  }

  const internalResult = {
    ok: true,
    outcome: "LISTED",
    versions: EXPECTED_PENDING_MIGRATIONS,
    unexpected: {
      hasRoles: false,
      hasSeeds: false,
      hasVault: false,
      hasExtraMigrations: false,
    },
  };
  return value.line === JSON.stringify(internalResult)
    ? { ok: true, line: "ADAPTER_RESULT ok:history-matched:20261229135531", exit: 0 }
    : failure;
}

/** Allows only the fixed, redacted output format for this dry-run starter. */
export function normalizeNailUpDevDryRunOutcome(value: unknown): AdapterOutcome {
  const failure = adapterFailure("starter-output");
  if (!isRecord(value) || typeof value.line !== "string") return failure;

  if (
    value.ok === false &&
    value.exit === 1 &&
    !/[\r\n]/.test(value.line) &&
    /^ADAPTER_RESULT fail:[a-z0-9-]+$/.test(value.line)
  ) {
    return { ok: false, line: value.line, exit: 1 };
  }

  let result: unknown;
  try {
    result = JSON.parse(value.line);
  } catch {
    return failure;
  }
  if (!isRecord(result)) return failure;

  if (
    value.ok === true &&
    value.exit === 0 &&
    hasExactKeys(result, ["ok", "outcome", "unexpected", "versions"]) &&
    result.ok === true &&
    result.outcome === "DRY_RUN_NO_PENDING" &&
    isStringArray(result.versions, []) &&
    isRecord(result.unexpected) &&
    hasExactKeys(result.unexpected, ["hasExtraMigrations", "hasRoles", "hasSeeds", "hasVault"]) &&
    result.unexpected.hasExtraMigrations === false &&
    result.unexpected.hasRoles === false &&
    result.unexpected.hasSeeds === false &&
    result.unexpected.hasVault === false
  ) {
    const internalResult = {
      ok: true,
      outcome: "DRY_RUN_NO_PENDING",
      versions: [],
      unexpected: {
        hasRoles: false,
        hasSeeds: false,
        hasVault: false,
        hasExtraMigrations: false,
      },
    };
    return value.line === JSON.stringify(internalResult)
      ? { ok: false, line: "ADAPTER_RESULT fail:no-pending-migrations", exit: 1 }
      : failure;
  }

  if (
    value.ok === false &&
    value.exit === 1 &&
    hasExactKeys(result, ["ok", "reason"]) &&
    result.ok === false &&
    typeof result.reason === "string" &&
    EXTRACTOR_FAILURE_REASONS.has(result.reason)
  ) {
    const internalResult = { ok: false, reason: result.reason };
    return value.line === JSON.stringify(internalResult)
      ? { ok: false, line: `ADAPTER_RESULT fail:${result.reason}`, exit: 1 }
      : failure;
  }

  if (
    value.ok !== true ||
    value.exit !== 0 ||
    !hasExactKeys(result, ["ok", "outcome", "unexpected", "versions"]) ||
    result.ok !== true ||
    result.outcome !== "DRY_RUN_PENDING" ||
    !Array.isArray(result.versions) ||
    !isStringArray(result.versions, EXPECTED_PENDING_MIGRATIONS) ||
    !isRecord(result.unexpected) ||
    !hasExactKeys(result.unexpected, ["hasExtraMigrations", "hasRoles", "hasSeeds", "hasVault"])
  ) {
    return failure;
  }

  const { hasRoles, hasSeeds, hasVault, hasExtraMigrations } = result.unexpected;
  if (
    typeof hasRoles !== "boolean" ||
    typeof hasSeeds !== "boolean" ||
    typeof hasVault !== "boolean" ||
    typeof hasExtraMigrations !== "boolean"
  ) {
    return failure;
  }

  const internalResult = {
    ok: true,
    outcome: "DRY_RUN_PENDING",
    versions: EXPECTED_PENDING_MIGRATIONS,
    unexpected: { hasRoles, hasSeeds, hasVault, hasExtraMigrations },
  };
  if (value.line !== JSON.stringify(internalResult)) return failure;
  if (hasRoles || hasSeeds || hasVault || hasExtraMigrations) {
    return { ok: false, line: "ADAPTER_RESULT fail:output-withheld", exit: 1 };
  }
  return {
    ok: true,
    line: "ADAPTER_RESULT ok:dry-run-pending:20261229135531",
    exit: 0,
  };
}

export function normalizeNailUpDevMigration2DryRunOutcome(value: unknown): AdapterOutcome {
  const failure = adapterFailure("starter-output");
  if (!isRecord(value) || typeof value.line !== "string") return failure;
  if (
    value.ok === false &&
    value.exit === 1 &&
    !/[\r\n]/.test(value.line) &&
    /^ADAPTER_RESULT fail:[a-z0-9-]+$/.test(value.line)
  ) {
    return { ok: false, line: value.line, exit: 1 };
  }
  let result: unknown;
  try {
    result = JSON.parse(value.line);
  } catch {
    return failure;
  }
  if (
    value.ok !== true ||
    value.exit !== 0 ||
    !isRecord(result) ||
    !hasExactKeys(result, ["ok", "outcome", "unexpected", "versions"]) ||
    result.ok !== true ||
    result.outcome !== "DRY_RUN_PENDING" ||
    !isStringArray(result.versions, ["20270101131605"]) ||
    !isRecord(result.unexpected)
  ) {
    return failure;
  }
  const unexpected = result.unexpected;
  if (
    !hasExactKeys(unexpected, ["hasExtraMigrations", "hasRoles", "hasSeeds", "hasVault"]) ||
    unexpected.hasRoles !== false ||
    unexpected.hasSeeds !== false ||
    unexpected.hasVault !== false ||
    unexpected.hasExtraMigrations !== false
  ) {
    return { ok: false, line: "ADAPTER_RESULT fail:output-withheld", exit: 1 };
  }
  const internal = {
    ok: true,
    outcome: "DRY_RUN_PENDING",
    versions: ["20270101131605"],
    unexpected: { hasRoles: false, hasSeeds: false, hasVault: false, hasExtraMigrations: false },
  };
  return value.line === JSON.stringify(internal)
    ? { ok: true, line: "ADAPTER_RESULT ok:dry-run-pending:20270101131605", exit: 0 }
    : failure;
}

export function normalizeNailUpDevMigration2ApplyOutcome(value: unknown): AdapterOutcome {
  const failure = adapterFailure("starter-output");
  if (!isRecord(value) || typeof value.line !== "string") return failure;
  if (
    value.ok === false &&
    value.exit === 1 &&
    /^ADAPTER_RESULT fail:[a-z0-9-]+$/.test(value.line)
  ) {
    return { ok: false, line: value.line, exit: 1 };
  }
  try {
    JSON.parse(value.line);
  } catch {
    return failure;
  }
  const internal = {
    ok: true,
    outcome: "FINISHED",
    versions: ["20270101131605"],
    unexpected: { hasRoles: false, hasSeeds: false, hasVault: false, hasExtraMigrations: false },
  };
  return value.ok === true &&
    value.exit === 0 &&
    value.line === JSON.stringify(internal)
    ? { ok: true, line: "ADAPTER_RESULT ok:applied:20270101131605", exit: 0 }
    : failure;
}

export function normalizeNailUpDevMigration2HistoryOutcome(value: unknown): AdapterOutcome {
  const failure = adapterFailure("starter-output");
  if (!isRecord(value) || typeof value.line !== "string") return failure;
  if (
    value.ok === false &&
    value.exit === 1 &&
    /^ADAPTER_RESULT fail:[a-z0-9-]+$/.test(value.line)
  ) {
    return { ok: false, line: value.line, exit: 1 };
  }
  try {
    JSON.parse(value.line);
  } catch {
    return failure;
  }
  const internal = {
    ok: true,
    outcome: "LISTED",
    versions: MIGRATION_2_VERSIONS,
    unexpected: { hasRoles: false, hasSeeds: false, hasVault: false, hasExtraMigrations: false },
  };
  return value.ok === true &&
    value.exit === 0 &&
    value.line === JSON.stringify(internal)
    ? { ok: true, line: "ADAPTER_RESULT ok:history-matched:20270101131605", exit: 0 }
    : failure;
}

function toCaptureReadable(stream: Readable): CaptureReadable {
  return {
    on(event: "data" | "error", listener: ((chunk: Uint8Array) => void) | ((error: Error) => void)) {
      if (event === "data") {
        stream.on("data", listener as (chunk: Buffer) => void);
      } else {
        stream.on("error", listener as (error: Error) => void);
      }
      return this;
    },
  };
}

function toCaptureChild(
  child: ChildProcessByStdio<null, Readable, Readable>,
): CaptureChild {
  const captureChild: CaptureChild = {
    stdout: toCaptureReadable(child.stdout),
    stderr: toCaptureReadable(child.stderr),
    on(event: "error" | "close", listener: ((error: Error) => void) | ((code: number | null, signal: string | null) => void)) {
      if (event === "error") {
        child.on("error", listener as (error: Error) => void);
      } else {
        child.on("close", (code, signal) => {
          (listener as (code: number | null, signal: string | null) => void)(
            code,
            signal === null ? null : String(signal),
          );
        });
      }
      return this;
    },
    kill(signal: "SIGKILL") {
      return child.kill(signal);
    },
  };
  return captureChild;
}

function spawnPinnedChild(
  executable: string,
  args: readonly string[],
  options: StarterSpawnOptions,
): CaptureChild {
  const child = spawn(executable, [...args], {
    cwd: options.cwd,
    env: { NODE_ENV: "production", ...options.env },
    shell: false,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  return toCaptureChild(child);
}

/**
 * Test seam: the supplied callback receives only the fixed executable,
 * operation, cwd and environment constructed here. Tests provide synthetic
 * event emitters; the production entrypoint below always uses node:child_process.
 */
async function runNailUpDevOperationWith(
  operation: "dry-run" | "apply" | "migration-history",
  connectionUrl: string,
  startChild: StarterSpawn,
  verifyCa: CaPreflightVerifier = verifyApprovedCaFile,
  resolveBinary: PinnedCliBinaryResolver = resolvePinnedSupabaseCliBinary,
  migrationDirectory: string = PROJECT_MIGRATIONS,
  migrationSpec: MigrationSpec = MIGRATION_1_SPEC,
): Promise<AdapterOutcome> {
  const preparedUrl = prepareConnectionUrl(connectionUrl);
  if (!preparedUrl.ok) return adapterFailure(preparedUrl.code);

  const targetFailure = connectionUrlFailureCode(preparedUrl.value);
  if (targetFailure !== undefined) {
    return adapterFailure(targetFailure);
  }

  try {
    const caPreflight = await verifyCa(APPROVED_CA_PATH);
    if (!caPreflight.ok) return adapterFailure("starter-ca-preflight");
  } catch {
    return adapterFailure("starter-ca-preflight");
  }

  const inventoryValid = migrationSpec === MIGRATION_2_SPEC
    ? await hasExpectedMigration2Inventory(migrationDirectory)
    : operation === "dry-run"
      ? await hasExpectedLocalMigrationInventory(migrationDirectory)
      : await hasExpectedLocalApplyMigrationInventory(migrationDirectory);
  if (!inventoryValid) {
    return adapterFailure("starter-migrations");
  }

  let executable: string;
  try {
    executable = await resolveBinary();
  } catch {
    return adapterFailure(osPlatform() === "darwin" && osArch() === "arm64" ? "starter-executable" : "starter-platform");
  }

  let isolatedHome: string;
  try {
    isolatedHome = await mkdtemp(join(tmpdir(), "nailup-supabase-cli-"));
  } catch {
    return adapterFailure("starter-config");
  }
  let isolatedTemp: string;
  try {
    isolatedTemp = await prepareIsolatedWorkspace(isolatedHome, migrationDirectory);
  } catch {
    try {
      await rm(isolatedHome, { recursive: true, force: true });
    } catch {
      return adapterFailure("starter-cleanup");
    }
    return adapterFailure("starter-config");
  }

  const args = Object.freeze(
    operation === "migration-history"
      ? ["migration", "list", `--remote=${preparedUrl.value}`, "--output-format", "json"]
      : [
          "db",
          "push",
          operation === "dry-run" ? "--dry-run" : "--yes",
          `--remote=${preparedUrl.value}`,
        ],
  );
  const options: StarterSpawnOptions = Object.freeze({
    cwd: isolatedHome,
    env: Object.freeze({
      HOME: isolatedHome,
      NO_COLOR: "1",
      NODE_ENV: "production",
      PATH: "/usr/bin:/bin",
      TERM: "dumb",
      TMPDIR: isolatedTemp,
    }),
    shell: false,
    stdio: ["ignore", "pipe", "pipe"] as const,
    windowsHide: true,
  });

  let outcome: AdapterOutcome;
  try {
    outcome = await captureChildOutputWith(
      () => startChild(executable, args, options),
      operation === "dry-run"
        ? (result) => extractDryRunOutput(result, migrationSpec)
        : operation === "apply"
          ? (result) => extractApplyOutput(result, migrationSpec)
          : (result) => extractMigrationHistoryOutput(result, migrationSpec),
    );
  } catch {
    outcome = adapterFailure("capture-unexpected");
  }

  try {
    await rm(isolatedHome, { recursive: true, force: true });
  } catch {
    return adapterFailure("starter-cleanup");
  }
  return outcome;
}

export function runNailUpDevDryRunWith(
  connectionUrl: string,
  startChild: StarterSpawn,
  verifyCa: CaPreflightVerifier = verifyApprovedCaFile,
  resolveBinary: PinnedCliBinaryResolver = resolvePinnedSupabaseCliBinary,
  migrationDirectory: string = PROJECT_MIGRATIONS,
): Promise<AdapterOutcome> {
  return runNailUpDevOperationWith(
    "dry-run",
    connectionUrl,
    startChild,
    verifyCa,
    resolveBinary,
    migrationDirectory,
  );
}

export function runNailUpDevApplyWith(
  connectionUrl: string,
  startChild: StarterSpawn,
  verifyCa: CaPreflightVerifier = verifyApprovedCaFile,
  resolveBinary: PinnedCliBinaryResolver = resolvePinnedSupabaseCliBinary,
  migrationDirectory: string = PROJECT_MIGRATIONS,
): Promise<AdapterOutcome> {
  return runNailUpDevOperationWith(
    "apply",
    connectionUrl,
    startChild,
    verifyCa,
    resolveBinary,
    migrationDirectory,
  );
}

export function runNailUpDevMigrationHistoryWith(
  connectionUrl: string,
  startChild: StarterSpawn,
  verifyCa: CaPreflightVerifier = verifyApprovedCaFile,
  resolveBinary: PinnedCliBinaryResolver = resolvePinnedSupabaseCliBinary,
  migrationDirectory: string = PROJECT_MIGRATIONS,
): Promise<AdapterOutcome> {
  return runNailUpDevOperationWith(
    "migration-history",
    connectionUrl,
    startChild,
    verifyCa,
    resolveBinary,
    migrationDirectory,
  );
}

/** Production entrypoint. This function is deliberately not called by tests. */
export function runNailUpDevDryRun(connectionUrl: string): Promise<AdapterOutcome> {
  return runNailUpDevDryRunWith(connectionUrl, spawnPinnedChild);
}

/** Production apply entrypoint; invocation is gated by a separate user action. */
export function runNailUpDevApply(connectionUrl: string): Promise<AdapterOutcome> {
  return runNailUpDevApplyWith(connectionUrl, spawnPinnedChild);
}

/** Production read-only migration-history entrypoint. */
export function runNailUpDevMigrationHistory(connectionUrl: string): Promise<AdapterOutcome> {
  return runNailUpDevMigrationHistoryWith(connectionUrl, spawnPinnedChild);
}

export function runNailUpDevMigration2DryRun(connectionUrl: string): Promise<AdapterOutcome> {
  return runNailUpDevMigration2DryRunWith(connectionUrl, spawnPinnedChild);
}

export function runNailUpDevMigration2Apply(connectionUrl: string): Promise<AdapterOutcome> {
  return runNailUpDevMigration2ApplyWith(connectionUrl, spawnPinnedChild);
}

export function runNailUpDevMigration2History(connectionUrl: string): Promise<AdapterOutcome> {
  return runNailUpDevMigration2HistoryWith(connectionUrl, spawnPinnedChild);
}

export function runNailUpDevMigration2DryRunWith(
  connectionUrl: string,
  startChild: StarterSpawn,
  verifyCa: CaPreflightVerifier = verifyApprovedCaFile,
  resolveBinary: PinnedCliBinaryResolver = resolvePinnedSupabaseCliBinary,
  migrationDirectory: string = PROJECT_MIGRATIONS,
): Promise<AdapterOutcome> {
  return runNailUpDevOperationWith(
    "dry-run",
    connectionUrl,
    startChild,
    verifyCa,
    resolveBinary,
    migrationDirectory,
    MIGRATION_2_SPEC,
  );
}

export function runNailUpDevMigration2ApplyWith(
  connectionUrl: string,
  startChild: StarterSpawn,
  verifyCa: CaPreflightVerifier = verifyApprovedCaFile,
  resolveBinary: PinnedCliBinaryResolver = resolvePinnedSupabaseCliBinary,
  migrationDirectory: string = PROJECT_MIGRATIONS,
): Promise<AdapterOutcome> {
  return runNailUpDevOperationWith(
    "apply",
    connectionUrl,
    startChild,
    verifyCa,
    resolveBinary,
    migrationDirectory,
    MIGRATION_2_SPEC,
  );
}

export function runNailUpDevMigration2HistoryWith(
  connectionUrl: string,
  startChild: StarterSpawn,
  verifyCa: CaPreflightVerifier = verifyApprovedCaFile,
  resolveBinary: PinnedCliBinaryResolver = resolvePinnedSupabaseCliBinary,
  migrationDirectory: string = PROJECT_MIGRATIONS,
): Promise<AdapterOutcome> {
  return runNailUpDevOperationWith(
    "migration-history",
    connectionUrl,
    startChild,
    verifyCa,
    resolveBinary,
    migrationDirectory,
    MIGRATION_2_SPEC,
  );
}
