import { spawn } from "node:child_process";
import { constants as fsConstants } from "node:fs";
import { open, realpath, stat } from "node:fs/promises";
import type { Stats } from "node:fs";
import { constants as signalConstants } from "node:os";
import {
  delimiter,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import type { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import type { ApprovedProject } from "../tests/fixtures/approved-project-allowlist";

const DATABASE_URL_NAME = "NAILUP_DEV_DATABASE_URL";
const PUBLIC_URL_NAME = "NEXT_PUBLIC_SUPABASE_URL";
const MAX_CREDENTIAL_BYTES = 16 * 1024;
const APPROVED_NPM_ARGS = [
  "run",
  "test:supabase",
  "--",
  "tests/supabase/admin-registry.supabase.spec.ts",
] as const;
const CHILD_ENVIRONMENT_NAMES = [
  "HOME",
  "TMPDIR",
  "USER",
  "LOGNAME",
  "LANG",
  "LC_ALL",
] as const;
const TERMINATION_SIGNALS: readonly NodeJS.Signals[] = ["SIGINT", "SIGTERM", "SIGHUP", "SIGQUIT"];
const SYSTEM_PATHS = ["/usr/bin", "/bin", "/usr/sbin", "/sbin"] as const;
const MAX_CAPTURE_BYTES = 256 * 1024;
const ANSI_ESCAPE_PATTERN = /\u001b\[[0-?]*[ -/]*[@-~]/g;
const SAFE_TEST_TITLES = [
  "creates the expected table structure, constraints, index and RLS",
  "has the exact policies and API-role grants",
  "defines private.is_admin as a secure, executable helper",
  "returns true only for a registered user and revokes API writes",
] as const;
const SAFE_GUARD_CODES = [
  "scan-failed",
  "tls-override",
  "pgssl-present",
  "allowlist-invalid",
  "database-url-missing",
  "database-url-invalid",
  "database-host-not-allowed",
  "supabase-url-invalid",
  "supabase-host-not-allowed",
  "tls-url-parameter",
  "url-parameter",
  "connection-evidence",
  "migration-directory-unreadable",
  "migration-filename-invalid",
  "migration-history-mismatch",
  "rollback-failed",
  "residue-visibility",
  "unexpected",
] as const;
const SAFE_SUMMARY_PATTERN =
  /^\s*(Test Files|Tests)\s+(\d+)\s+(passed|failed|skipped)(?:\s*\|\s*(\d+)\s+(passed|failed|skipped))?(?:\s*\(\d+\))?\s*$/;

export type LoaderFailureCode =
  | "usage"
  | "mac-only"
  | "node-baseline"
  | "node-options"
  | "credential-path"
  | "credential-file"
  | "credential-permissions"
  | "credential-format"
  | "credential-target"
  | "public-url"
  | "tls-override"
  | "pgssl-present"
  | "environment-handoff"
  | "child-start";

export class Tier2aLoaderError extends Error {
  readonly code: LoaderFailureCode;

  constructor(code: LoaderFailureCode) {
    super(`Tier 2a loader rejected the request (${code}).`);
    this.name = "Tier2aLoaderError";
    this.code = code;
  }
}

export type LoaderEnvironmentSnapshot = {
  readonly databaseUrl: string | undefined;
  readonly supabaseUrl: string | undefined;
  readonly tlsRejectUnauthorized: string | undefined;
  readonly pgsslNames: readonly string[];
};

type ChildProcessLike = {
  readonly stdout: Readable;
  readonly stderr: Readable;
  on(event: "spawn", listener: () => void): unknown;
  on(event: "error", listener: (error: Error) => void): unknown;
  on(
    event: "close",
    listener: (code: number | null, signal: NodeJS.Signals | null) => void,
  ): unknown;
  kill(signal?: NodeJS.Signals): boolean;
};

type SignalSource = {
  on(signal: NodeJS.Signals, listener: () => void): unknown;
  off(signal: NodeJS.Signals, listener: () => void): unknown;
};

type SpawnOptions = {
  cwd: string;
  env: NodeJS.ProcessEnv;
  shell: false;
  stdio: ["ignore", "pipe", "pipe"];
};

type SpawnProcess = (
  command: string,
  args: string[],
  options: SpawnOptions,
) => ChildProcessLike;

type CredentialMetadata = Pick<
  Stats,
  "size" | "mode" | "uid" | "dev" | "ino" | "nlink" | "mtimeMs" | "ctimeMs" | "isFile"
>;

type CredentialFileHandle = {
  stat: () => Promise<CredentialMetadata>;
  read: (
    buffer: Uint8Array,
    offset: number,
    length: number,
    position: number,
  ) => Promise<{ bytesRead: number }>;
  close: () => Promise<void>;
};

type FileOperations = {
  realpath: (path: string) => Promise<string>;
  stat: (path: string) => Promise<CredentialMetadata>;
  open: (path: string, flags: number) => Promise<CredentialFileHandle>;
};

export type RunTier2aMacInput = {
  readonly args: readonly string[];
  readonly platform: string;
  readonly nodeVersion: string;
  readonly nodeExecutablePath: string;
  readonly nodeOptions: string | undefined;
  readonly currentUserId: number | undefined;
  readonly parentEnvironment: Readonly<Record<string, string | undefined>>;
  readonly approvedProjects: readonly ApprovedProject[];
  readonly readEnvironmentSnapshot: (
    databaseUrlOverride: string,
  ) => LoaderEnvironmentSnapshot;
};

export type RunTier2aMacDependencies = {
  readonly repoRoot?: string;
  readonly workspaceRoot?: string;
  readonly fileOperations?: FileOperations;
  readonly spawnProcess?: SpawnProcess;
  readonly signalSource?: SignalSource;
  readonly reportSafeDiagnostic?: (line: string) => void;
};

function reject(code: LoaderFailureCode): never {
  throw new Tier2aLoaderError(code);
}

export function parseCredentialFileArgument(args: readonly string[], platform: string): string {
  if (platform !== "darwin") reject("mac-only");
  if (args.length !== 1 || typeof args[0] !== "string" || args[0].length === 0) {
    reject("usage");
  }
  const filePath = args[0];
  if (!isAbsolute(filePath)) reject("credential-path");
  return filePath;
}

export function parseCredentialBytes(bytes: Uint8Array): string {
  if (bytes.length === 0 || bytes.length > MAX_CREDENTIAL_BYTES) reject("credential-format");
  let length = bytes.length;
  if (bytes[length - 1] === 0x0a) length -= 1;
  if (length === 0) reject("credential-format");

  for (let index = 0; index < length; index += 1) {
    const byte = bytes[index] as number;
    if (byte < 0x21 || byte > 0x7e || byte === 0x22 || byte === 0x23 || byte === 0x27 || byte === 0x5c) {
      reject("credential-format");
    }
  }
  const value = String.fromCharCode(...bytes.subarray(0, length));
  if (!/^(?:postgres|postgresql):\/\//.test(value) || /[?#]/.test(value) || /%(?![0-9a-f]{2})/i.test(value)) {
    reject("credential-format");
  }
  return value;
}

export function findDevelopmentProject(
  projects: readonly ApprovedProject[],
): ApprovedProject {
  const project = projects.find((entry) => entry.name === "nail-up-dev");
  if (
    !project ||
    project.projectRef.length === 0 ||
    project.apiHost.length === 0 ||
    project.databaseHost.length === 0
  ) {
    reject("credential-target");
  }
  return project;
}

export function validateDatabaseUrl(value: string, project: ApprovedProject): string {
  const rawMatch =
    /^(postgres|postgresql):\/\/([^:@/]+):([^@/]+)@([^/:?#]+):5432\/postgres$/.exec(value);
  if (
    !rawMatch ||
    rawMatch[4].toLowerCase() !== project.databaseHost.toLowerCase()
  ) {
    reject("credential-target");
  }
  let databaseUrl: URL;
  try {
    databaseUrl = new URL(value);
  } catch {
    reject("credential-format");
  }
  if (
    (databaseUrl.protocol !== "postgres:" && databaseUrl.protocol !== "postgresql:") ||
    databaseUrl.username.length === 0 ||
    databaseUrl.password.length === 0 ||
    databaseUrl.hostname.toLowerCase() !== project.databaseHost.toLowerCase() ||
    databaseUrl.port !== "5432" ||
    databaseUrl.pathname !== "/postgres" ||
    databaseUrl.search.length > 0 ||
    databaseUrl.hash.length > 0 ||
    /[?#]/.test(value)
  ) {
    reject("credential-target");
  }
  return value;
}

export function validatePublicProjectUrl(
  value: string | undefined,
  project: ApprovedProject,
): string {
  if (value === undefined || value.length === 0) reject("public-url");
  const rawMatch = /^https:\/\/([^/?#]+)\/?$/.exec(value);
  if (!rawMatch || rawMatch[1] !== project.apiHost) reject("public-url");
  let apiUrl: URL;
  try {
    apiUrl = new URL(value);
  } catch {
    reject("public-url");
  }
  if (
    apiUrl.protocol !== "https:" ||
    apiUrl.username.length > 0 ||
    apiUrl.password.length > 0 ||
    apiUrl.hostname.toLowerCase() !== project.apiHost.toLowerCase() ||
    apiUrl.port.length > 0 ||
    apiUrl.pathname !== "/" ||
    apiUrl.search.length > 0 ||
    apiUrl.hash.length > 0 ||
    /[?#]/.test(value)
  ) {
    reject("public-url");
  }
  return value;
}

function isWithinDirectory(directory: string, candidate: string): boolean {
  const pathFromDirectory = relative(directory, candidate);
  return (
    pathFromDirectory === "" ||
    (!isAbsolute(pathFromDirectory) &&
      pathFromDirectory !== ".." &&
      !pathFromDirectory.startsWith(`..${sep}`))
  );
}

async function readExternalCredentialFile(
  filePath: string,
  repoRoot: string,
  workspaceRoot: string,
  currentUserId: number,
  operations: FileOperations,
): Promise<Uint8Array> {
  if (!isAbsolute(filePath)) reject("credential-path");
  const absolutePath = resolve(filePath);
  const absoluteRepoRoot = resolve(repoRoot);
  const absoluteWorkspaceRoot = resolve(workspaceRoot);
  if (
    isWithinDirectory(absoluteRepoRoot, absolutePath) ||
    isWithinDirectory(absoluteWorkspaceRoot, absolutePath)
  ) {
    reject("credential-path");
  }

  let resolvedPath: string;
  let resolvedRoot: string;
  let resolvedWorkspaceRoot: string;
  try {
    [resolvedRoot, resolvedWorkspaceRoot, resolvedPath] = await Promise.all([
      operations.realpath(absoluteRepoRoot),
      operations.realpath(absoluteWorkspaceRoot),
      operations.realpath(absolutePath),
    ]);
  } catch {
    reject("credential-file");
  }
  if (
    isWithinDirectory(resolvedRoot, resolvedPath) ||
    isWithinDirectory(resolvedWorkspaceRoot, resolvedPath)
  ) {
    reject("credential-path");
  }

  let handle: CredentialFileHandle | undefined;
  let readBuffer: Buffer | undefined;
  let contents: Uint8Array | undefined;
  try {
    handle = await operations.open(resolvedPath, fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW);
    const metadata = await handle.stat();
    if (!metadata.isFile() || metadata.size <= 0 || metadata.size > MAX_CREDENTIAL_BYTES) {
      reject("credential-format");
    }
    if (
      metadata.uid !== currentUserId ||
      metadata.nlink !== 1 ||
      (metadata.mode & 0o077) !== 0 ||
      (metadata.mode & 0o111) !== 0 ||
      (metadata.mode & 0o7000) !== 0 ||
      (metadata.mode & 0o400) === 0
    ) {
      reject("credential-permissions");
    }

    const resolvedAfterOpen = await operations.realpath(resolvedPath);
    if (
      resolvedAfterOpen !== resolvedPath ||
      isWithinDirectory(resolvedRoot, resolvedAfterOpen) ||
      isWithinDirectory(resolvedWorkspaceRoot, resolvedAfterOpen)
    ) {
      reject("credential-path");
    }
    const pathMetadata = await operations.stat(resolvedAfterOpen);
    if (
      pathMetadata.dev !== metadata.dev ||
      pathMetadata.ino !== metadata.ino ||
      pathMetadata.nlink !== metadata.nlink
    ) {
      reject("credential-path");
    }

    readBuffer = Buffer.alloc(MAX_CREDENTIAL_BYTES + 1);
    let bytesRead = 0;
    while (bytesRead < readBuffer.length) {
      const result = await handle.read(
        readBuffer,
        bytesRead,
        readBuffer.length - bytesRead,
        bytesRead,
      );
      if (result.bytesRead === 0) break;
      bytesRead += result.bytesRead;
    }
    if (bytesRead === 0 || bytesRead > MAX_CREDENTIAL_BYTES) reject("credential-format");

    const finalMetadata = await handle.stat();
    if (
      finalMetadata.dev !== metadata.dev ||
      finalMetadata.ino !== metadata.ino ||
      finalMetadata.nlink !== 1 ||
      finalMetadata.size !== metadata.size ||
      finalMetadata.mtimeMs !== metadata.mtimeMs ||
      finalMetadata.ctimeMs !== metadata.ctimeMs ||
      bytesRead !== metadata.size
    ) {
      reject("credential-file");
    }
    contents = Buffer.from(readBuffer.subarray(0, bytesRead));
  } catch (error) {
    contents?.fill(0);
    if (error instanceof Tier2aLoaderError) throw error;
    reject("credential-file");
  } finally {
    readBuffer?.fill(0);
    if (handle) {
      try {
        await handle.close();
      } catch {
        contents?.fill(0);
        reject("credential-file");
      }
    }
  }
  if (!contents) reject("credential-file");
  return contents;
}

function makeChildEnvironment(
  parentEnvironment: Readonly<Record<string, string | undefined>>,
  databaseUrl: string,
  publicUrl: string,
  nodeBinDirectory: string,
): NodeJS.ProcessEnv {
  const childEnvironment: NodeJS.ProcessEnv = {
    NODE_ENV: "test",
    PATH: [nodeBinDirectory, ...SYSTEM_PATHS].join(delimiter),
    npm_config_userconfig: "/dev/null",
    npm_config_globalconfig: "/dev/null",
    npm_config_script_shell: "/bin/sh",
    npm_config_ignore_scripts: "false",
    npm_config_node_options: "",
    npm_config_logs_max: "0",
  };
  for (const name of CHILD_ENVIRONMENT_NAMES) {
    const value = parentEnvironment[name];
    if (value !== undefined) childEnvironment[name] = value;
  }
  childEnvironment[DATABASE_URL_NAME] = databaseUrl;
  childEnvironment[PUBLIC_URL_NAME] = publicUrl;
  return childEnvironment;
}

type OutputCapture = {
  chunks: Buffer[];
  size: number;
  truncated: boolean;
  failed: boolean;
};

function createOutputCapture(): OutputCapture {
  return { chunks: [], size: 0, truncated: false, failed: false };
}

function captureOutput(capture: OutputCapture, chunk: Uint8Array): void {
  if (capture.truncated || capture.failed) return;
  if (capture.size + chunk.byteLength > MAX_CAPTURE_BYTES) {
    for (const capturedChunk of capture.chunks) capturedChunk.fill(0);
    capture.chunks = [];
    capture.size = 0;
    capture.truncated = true;
    return;
  }
  const copy = Buffer.from(chunk);
  capture.chunks.push(copy);
  capture.size += copy.length;
}

function consumeOutput(capture: OutputCapture): string {
  if (capture.truncated || capture.failed) {
    for (const chunk of capture.chunks) chunk.fill(0);
    capture.chunks = [];
    capture.size = 0;
    return "";
  }
  const combined = Buffer.concat(capture.chunks);
  for (const chunk of capture.chunks) chunk.fill(0);
  capture.chunks = [];
  capture.size = 0;
  const output = combined.toString("utf8");
  combined.fill(0);
  return output;
}

export function safeTestDiagnostics(
  stdout: Uint8Array,
  stderr: Uint8Array,
  outputTruncated = false,
): readonly string[] {
  const stdoutCopy = Buffer.from(stdout);
  const stderrCopy = Buffer.from(stderr);
  let rawOutput = `${stdoutCopy.toString("utf8")}\n${stderrCopy.toString("utf8")}`;
  stdoutCopy.fill(0);
  stderrCopy.fill(0);
  const lines = rawOutput.replace(ANSI_ESCAPE_PATTERN, "").split(/\r?\n/);
  const diagnostics = new Set<string>();

  for (const line of lines) {
    const summary = SAFE_SUMMARY_PATTERN.exec(line);
    if (summary) {
      const state = summary[3];
      const remainder = summary[4] ? `; ${summary[4]} ${summary[5]}` : "";
      diagnostics.add(`${summary[1]}: ${summary[2]} ${state}${remainder}`);
    }

    for (const title of SAFE_TEST_TITLES) {
      if (!line.includes(title)) continue;
      if (/[✓✔]/.test(line)) diagnostics.add(`Test passed: ${title}`);
      else if (/[×✗]/.test(line)) diagnostics.add(`Test failed: ${title}`);
    }

    for (const code of SAFE_GUARD_CODES) {
      if (line.includes(`Tier 2a guard failed: ${code}`)) {
        diagnostics.add(`Tier 2a guard failure: ${code}`);
      }
    }
  }

  rawOutput = "";
  lines.fill("");
  if (outputTruncated) diagnostics.add("Some child output exceeded the safe diagnostic limit and was withheld.");
  if (diagnostics.size === 0) diagnostics.add("No recognized safe test diagnostics; child output was withheld.");
  return [...diagnostics];
}

function safeDiagnosticsFromCaptures(
  stdout: OutputCapture,
  stderr: OutputCapture,
): readonly string[] {
  const truncated = stdout.truncated || stderr.truncated || stdout.failed || stderr.failed;
  let stdoutText = consumeOutput(stdout);
  let stderrText = consumeOutput(stderr);
  const stdoutBytes = Buffer.from(stdoutText, "utf8");
  const stderrBytes = Buffer.from(stderrText, "utf8");
  const diagnostics = safeTestDiagnostics(stdoutBytes, stderrBytes, truncated);
  stdoutText = "";
  stderrText = "";
  stdoutBytes.fill(0);
  stderrBytes.fill(0);
  return diagnostics;
}

function exitStatusForSignal(signal: NodeJS.Signals): number {
  return 128 + (signalConstants.signals[signal] ?? 1);
}

function runApprovedChild(
  npmExecutable: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
  spawnProcess: SpawnProcess,
  signalSource: SignalSource,
  reportSafeDiagnostic: (line: string) => void,
): Promise<number> {
  let child: ChildProcessLike;
  try {
    child = spawnProcess(npmExecutable, [...APPROVED_NPM_ARGS], {
      cwd,
      env,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    return Promise.reject(new Tier2aLoaderError("child-start"));
  }

  return new Promise((resolvePromise) => {
    let started = false;
    let requestedSignal: NodeJS.Signals | undefined;
    let terminationFailed = false;
    let childError = false;
    let killErrorEscalated = false;
    const signalListeners = new Map<NodeJS.Signals, () => void>();
    const stdout = createOutputCapture();
    const stderr = createOutputCapture();
    const cleanup = (): void => {
      for (const signal of TERMINATION_SIGNALS) {
        const listener = signalListeners.get(signal);
        if (listener) signalSource.off(signal, listener);
      }
    };
    const onTerminationSignal = (signal: NodeJS.Signals): void => {
      requestedSignal = signal;
      try {
        if (!child.kill(signal)) throw new Error("Signal forwarding failed");
      } catch {
        try {
          if (!child.kill("SIGKILL")) terminationFailed = true;
        } catch {
          terminationFailed = true;
        }
      }
    };
    const finish = (code: number | null, signal: NodeJS.Signals | null): void => {
      cleanup();
      const diagnostics = safeDiagnosticsFromCaptures(stdout, stderr);
      let status = code !== null ? code : signal ? exitStatusForSignal(requestedSignal ?? signal) : 1;
      try {
        for (const line of diagnostics) reportSafeDiagnostic(line);
      } catch {
        status = 1;
      }
      if (childError || terminationFailed) status = 1;
      resolvePromise(status);
    };
    const onChildError = (): void => {
      childError = true;
      if (!started || killErrorEscalated) return;
      killErrorEscalated = true;
      try {
        if (!child.kill("SIGKILL")) terminationFailed = true;
      } catch {
        terminationFailed = true;
      }
    };

    child.stdout.on("data", (chunk: Buffer) => captureOutput(stdout, chunk));
    child.stderr.on("data", (chunk: Buffer) => captureOutput(stderr, chunk));
    child.stdout.on("error", () => {
      stdout.failed = true;
      for (const chunk of stdout.chunks) chunk.fill(0);
      stdout.chunks = [];
      stdout.size = 0;
    });
    child.stderr.on("error", () => {
      stderr.failed = true;
      for (const chunk of stderr.chunks) chunk.fill(0);
      stderr.chunks = [];
      stderr.size = 0;
    });
    child.on("spawn", () => {
      started = true;
    });
    child.on("error", onChildError);
    child.on("close", (code, signal) => finish(code, signal));

    for (const signal of TERMINATION_SIGNALS) {
      const listener = (): void => onTerminationSignal(signal);
      signalListeners.set(signal, listener);
      signalSource.on(signal, listener);
    }
  });
}

const defaultFileOperations: FileOperations = { open, realpath, stat };
const defaultRepoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const defaultSpawnProcess: SpawnProcess = (command, args, options) => {
  const child = spawn(command, args, options);
  if (!child.stdout || !child.stderr) {
    throw new Tier2aLoaderError("child-start");
  }
  return child as ChildProcessLike;
};

export async function runTier2aMac(
  input: RunTier2aMacInput,
  dependencies: RunTier2aMacDependencies = {},
): Promise<number> {
  if (input.platform !== "darwin") reject("mac-only");
  if (!/^v24\./.test(input.nodeVersion)) reject("node-baseline");
  if (input.nodeOptions) reject("node-options");
  if (!input.nodeExecutablePath || !isAbsolute(input.nodeExecutablePath)) reject("node-baseline");
  if (input.currentUserId === undefined || !Number.isInteger(input.currentUserId)) {
    reject("credential-permissions");
  }
  const filePath = parseCredentialFileArgument(input.args, input.platform);
  const project = findDevelopmentProject(input.approvedProjects);

  const operations = dependencies.fileOperations ?? defaultFileOperations;
  const repoRoot = dependencies.repoRoot ?? defaultRepoRoot;
  const workspaceRoot = dependencies.workspaceRoot ?? process.cwd();
  const spawnProcess = dependencies.spawnProcess ?? defaultSpawnProcess;
  const signalSource = dependencies.signalSource ?? process;
  const reportSafeDiagnostic = dependencies.reportSafeDiagnostic ?? console.log;
  const nodeBinDirectory = dirname(input.nodeExecutablePath);
  const npmExecutable = join(nodeBinDirectory, "npm");

  let credentialBytes: Uint8Array | undefined;
  let databaseUrl = "";
  let publicUrl = "";
  let snapshot: LoaderEnvironmentSnapshot | undefined;
  let childEnvironment: NodeJS.ProcessEnv | undefined;
  try {
    credentialBytes = await readExternalCredentialFile(
      filePath,
      repoRoot,
      workspaceRoot,
      input.currentUserId,
      operations,
    );
    databaseUrl = validateDatabaseUrl(parseCredentialBytes(credentialBytes), project);
    snapshot = input.readEnvironmentSnapshot(databaseUrl);

    if (snapshot.tlsRejectUnauthorized === "0") reject("tls-override");
    if (snapshot.pgsslNames.length > 0) reject("pgssl-present");
    if (snapshot.databaseUrl !== databaseUrl) reject("environment-handoff");

    publicUrl = validatePublicProjectUrl(snapshot.supabaseUrl, project);
    childEnvironment = makeChildEnvironment(
      input.parentEnvironment,
      databaseUrl,
      publicUrl,
      nodeBinDirectory,
    );
    return await runApprovedChild(
      npmExecutable,
      repoRoot,
      childEnvironment,
      spawnProcess,
      signalSource,
      reportSafeDiagnostic,
    );
  } finally {
    credentialBytes?.fill(0);
    if (childEnvironment) {
      childEnvironment[DATABASE_URL_NAME] = "";
      childEnvironment[PUBLIC_URL_NAME] = "";
      delete childEnvironment[DATABASE_URL_NAME];
      delete childEnvironment[PUBLIC_URL_NAME];
    }
    databaseUrl = "";
    publicUrl = "";
    snapshot = undefined;
    childEnvironment = undefined;
  }
}
