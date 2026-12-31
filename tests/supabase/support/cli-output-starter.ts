import { spawn, type ChildProcessByStdio } from "node:child_process";
import { lstat, mkdir, mkdtemp, readFile, realpath, rm, symlink } from "node:fs/promises";
import { arch as osArch, platform as osPlatform, tmpdir } from "node:os";
import { dirname, isAbsolute, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Readable } from "node:stream";
import { APPROVED_PROJECT_ALLOWLIST } from "../../fixtures/approved-project-allowlist";
import { adapterFailure, type AdapterOutcome } from "./cli-output-adapter";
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
const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const PROJECT_CONFIG = join(REPOSITORY_ROOT, "supabase", "config.toml");
const PROJECT_MIGRATIONS = join(REPOSITORY_ROOT, "supabase", "migrations");
const TARGET = APPROVED_PROJECT_ALLOWLIST.find((project) => project.name === "nail-up-dev");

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

async function prepareIsolatedWorkspace(root: string): Promise<string> {
  const supabaseDirectory = join(root, "supabase");
  const temporaryDirectory = join(root, "tmp");
  await Promise.all([
    mkdir(supabaseDirectory, { mode: 0o700 }),
    mkdir(temporaryDirectory, { mode: 0o700 }),
  ]);
  await Promise.all([
    symlink(PROJECT_CONFIG, join(supabaseDirectory, "config.toml"), "file"),
    symlink(PROJECT_MIGRATIONS, join(supabaseDirectory, "migrations"), "dir"),
  ]);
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

function validateConnectionUrl(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_CONNECTION_URL_LENGTH ||
    /[\u0000-\u0020\u007f]/.test(value) ||
    TARGET === undefined
  ) {
    return false;
  }

  try {
    const url = new URL(value);
    return (
      (url.protocol === "postgres:" || url.protocol === "postgresql:") &&
      url.hostname === TARGET.databaseHost &&
      (url.port === "" || url.port === "5432") &&
      url.pathname === "/postgres" &&
      url.username.length > 0 &&
      url.password.length > 0 &&
      !value.includes("?") &&
      !value.includes("#") &&
      url.search === "" &&
      url.hash === ""
    );
  } catch {
    return false;
  }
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
export async function runNailUpDevDryRunWith(
  connectionUrl: string,
  startChild: StarterSpawn,
): Promise<AdapterOutcome> {
  if (!validateConnectionUrl(connectionUrl)) return adapterFailure("starter-target");

  let executable: string;
  try {
    executable = await resolvePinnedSupabaseCliBinary();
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
    isolatedTemp = await prepareIsolatedWorkspace(isolatedHome);
  } catch {
    try {
      await rm(isolatedHome, { recursive: true, force: true });
    } catch {
      return adapterFailure("starter-cleanup");
    }
    return adapterFailure("starter-config");
  }

  const args = Object.freeze([
    "db",
    "push",
    "--dry-run",
    `--remote=${connectionUrl}`,
  ]);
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
      extractCliOutput,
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

/** Production entrypoint. This function is deliberately not called by tests. */
export function runNailUpDevDryRun(connectionUrl: string): Promise<AdapterOutcome> {
  return runNailUpDevDryRunWith(connectionUrl, spawnPinnedChild);
}
