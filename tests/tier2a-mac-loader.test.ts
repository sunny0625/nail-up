import { constants as fsConstants } from "node:fs";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { APPROVED_PROJECT_ALLOWLIST } from "./fixtures/approved-project-allowlist";
import { readEnvironmentSnapshot } from "./supabase/support/environment";
import {
  parseCredentialBytes,
  parseCredentialFileArgument,
  runTier2aMac,
  safeTestDiagnostics,
  Tier2aLoaderError,
  validateDatabaseUrl,
  validatePublicProjectUrl,
} from "../scripts/tier2a-mac-loader";

const project = APPROVED_PROJECT_ALLOWLIST[0]!;
const credentialUrl = [
  "postgresql://",
  "synthetic-user",
  ":",
  "nonfunctional-password-canary",
  "@",
  project.databaseHost,
  ":5432/postgres",
].join("");
const publicUrl = `https://${project.apiHost}`;
const externalPath = "/tmp/nail-up-synthetic-credential";
const repoRoot = "/repo";
const databaseUrlName = "NAILUP_DEV_DATABASE_URL";
const publicUrlName = "NEXT_PUBLIC_SUPABASE_URL";
const tlsOverrideName = ["NODE", "TLS", "REJECT", "UNAUTHORIZED"].join("_");
const pgsslModeName = ["PGSSL", "MODE"].join("");
const credentialBytes = new TextEncoder().encode(credentialUrl);

function bytes(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

function expectLoaderError(action: () => unknown, code: string): void {
  try {
    action();
    throw new Error("Expected loader rejection");
  } catch (error) {
    expect(error).toBeInstanceOf(Tier2aLoaderError);
    expect(error).toMatchObject({ code });
    expect((error as Error).message).not.toContain("nonfunctional-password-canary");
  }
}

function makeMetadata(
  overrides: Partial<{
    size: number;
    mode: number;
    uid: number;
    dev: number;
    ino: number;
    nlink: number;
    mtimeMs: number;
    ctimeMs: number;
    isFile: () => boolean;
  }> = {},
) {
  return {
    size: credentialBytes.length,
    mode: 0o100400,
    uid: 501,
    dev: 1,
    ino: 2,
    nlink: 1,
    mtimeMs: 1,
    ctimeMs: 1,
    isFile: () => true,
    ...overrides,
  };
}

function makeChild() {
  class FakeChild extends EventEmitter {
    readonly stdout = new PassThrough();
    readonly stderr = new PassThrough();
    readonly killedWith: NodeJS.Signals[] = [];
    killBehavior: (signal: NodeJS.Signals) => boolean = () => true;

    kill(signal: NodeJS.Signals = "SIGTERM"): boolean {
      this.killedWith.push(signal);
      return this.killBehavior(signal);
    }
  }
  return new FakeChild();
}

function makeFileOperations(options: {
  readonly fileBytes?: Uint8Array;
  readonly handleMetadata?: ReturnType<typeof makeMetadata>;
  readonly pathMetadata?: ReturnType<typeof makeMetadata>;
  readonly realpath?: (path: string) => Promise<string>;
  readonly openError?: Error;
  readonly onOpen?: (flags: number) => void;
} = {}) {
  const fileBytes = options.fileBytes ?? credentialBytes;
  const handleMetadata = options.handleMetadata ?? makeMetadata({ size: fileBytes.length });
  let offset = 0;
  return {
    realpath: options.realpath ?? (async (path: string) => path),
    stat: vi.fn(async () => options.pathMetadata ?? handleMetadata),
    open: vi.fn(async (_path: string, flags: number) => {
      options.onOpen?.(flags);
      if (options.openError) throw options.openError;
      offset = 0;
      return {
        stat: async () => handleMetadata,
        read: async (target: Uint8Array, targetOffset: number, length: number) => {
          const bytesAvailable = Math.max(0, fileBytes.length - offset);
          const bytesRead = Math.min(length, bytesAvailable);
          target.set(fileBytes.subarray(offset, offset + bytesRead), targetOffset);
          offset += bytesRead;
          return { bytesRead };
        },
        close: async () => undefined,
      };
    }),
  };
}

function makeRun(
  options: {
    readonly snapshot?: Partial<{
      databaseUrl: string | undefined;
      supabaseUrl: string | undefined;
      tlsRejectUnauthorized: string | undefined;
      pgsslNames: readonly string[];
    }>;
    readonly parentEnvironment?: Readonly<Record<string, string | undefined>>;
    readonly exitCode?: number | null;
    readonly exitSignal?: NodeJS.Signals | null;
    readonly nodeVersion?: string;
    readonly nodeOptions?: string;
    readonly credentialPath?: string;
    readonly fileOperations?: ReturnType<typeof makeFileOperations>;
    readonly workspaceRoot?: string;
    readonly signalSource?: EventEmitter;
    readonly stdout?: string;
    readonly stderr?: string;
    readonly reportSafeDiagnostic?: (line: string) => void;
    readonly spawnProcess?: (
      command: string,
      args: string[],
      options: {
        cwd: string;
        env: NodeJS.ProcessEnv;
        shell: false;
        stdio: ["ignore", "pipe", "pipe"];
      },
    ) => ReturnType<typeof makeChild>;
  } = {},
) {
  const child = makeChild();
  const signalSource = options.signalSource ?? new EventEmitter();
  const captured: {
    command?: string;
    args?: string[];
    options?: {
      cwd: string;
      env: NodeJS.ProcessEnv;
      shell: false;
      stdio: ["ignore", "pipe", "pipe"];
    };
    liveEnvironment?: NodeJS.ProcessEnv;
  } = {};
  const snapshotReader = vi.fn((databaseUrlOverride: string) => ({
    databaseUrl: Object.hasOwn(options.snapshot ?? {}, "databaseUrl")
      ? options.snapshot?.databaseUrl
      : databaseUrlOverride,
    supabaseUrl: Object.hasOwn(options.snapshot ?? {}, "supabaseUrl")
      ? options.snapshot?.supabaseUrl
      : publicUrl,
    tlsRejectUnauthorized: options.snapshot?.tlsRejectUnauthorized,
    pgsslNames: options.snapshot?.pgsslNames ?? [],
  }));
  const spawnProcess =
    options.spawnProcess ??
    ((command, args, spawnOptions) => {
      captured.command = command;
      captured.args = args;
      captured.options = { ...spawnOptions, env: { ...spawnOptions.env } };
      captured.liveEnvironment = spawnOptions.env;
      setImmediate(() => {
        child.emit("spawn");
        if (options.stdout) child.stdout.write(options.stdout);
        if (options.stderr) child.stderr.write(options.stderr);
        child.stdout.end();
        child.stderr.end();
        child.emit("close", options.exitCode ?? 0, options.exitSignal ?? null);
      });
      return child;
    });

  const fileOperations = options.fileOperations ?? makeFileOperations();
  const result = runTier2aMac(
    {
      args: [options.credentialPath ?? externalPath],
      platform: "darwin",
      nodeVersion: options.nodeVersion ?? "v24.24.0",
      nodeExecutablePath: "/nvm/bin/node",
      nodeOptions: options.nodeOptions,
      currentUserId: 501,
      parentEnvironment: {
        PATH: "/attacker-controlled",
        HOME: "/home/synthetic",
        NODE_ENV: "production",
        CI: "true",
        SHELL: "/unexpected/shell",
        TERM: "synthetic",
        npm_config_script_shell: "/unexpected/shell",
        [tlsOverrideName]: "0",
        [pgsslModeName]: "disable",
        [databaseUrlName]: "inherited-database-url-canary",
        ...options.parentEnvironment,
      },
      approvedProjects: APPROVED_PROJECT_ALLOWLIST,
      readEnvironmentSnapshot: snapshotReader,
    },
    {
      repoRoot,
      workspaceRoot: options.workspaceRoot ?? repoRoot,
      signalSource,
      fileOperations,
      spawnProcess,
      reportSafeDiagnostic: options.reportSafeDiagnostic ?? (() => undefined),
    },
  );
  return { result, child, signalSource, captured, snapshotReader, fileOperations };
}

describe("Mac-only Tier 2a credential loader", () => {
  it("accepts a single raw credential URL with or without one final LF", () => {
    expect(parseCredentialBytes(bytes(credentialUrl))).toBe(credentialUrl);
    expect(parseCredentialBytes(bytes(`${credentialUrl}\n`))).toBe(credentialUrl);
  });

  it("uses the supplied file URL as the environment snapshot override", () => {
    expect(readEnvironmentSnapshot(credentialUrl).databaseUrl).toBe(credentialUrl);
  });

  it.each([
    ["empty", ""],
    ["blank line", "\n"],
    ["multiple lines", `${credentialUrl}\n${credentialUrl}`],
    ["two final newlines", `${credentialUrl}\n\n`],
    ["BOM", `\uFEFF${credentialUrl}`],
    ["CR", `${credentialUrl}\r`],
    ["leading whitespace", ` ${credentialUrl}`],
    ["trailing whitespace", `${credentialUrl} `],
    ["quoted value", `"${credentialUrl}"`],
    ["comment", `${credentialUrl} # comment`],
    ["assignment", `${databaseUrlName}=${credentialUrl}`],
    ["malformed URL", "not-a-database-url"],
    ["malformed escape", credentialUrl.replace("nonfunctional-password-canary", "bad%2")],
  ])("rejects %s input without echoing it", (_label, input) => {
    expectLoaderError(() => parseCredentialBytes(bytes(input)), "credential-format");
  });

  it.each([
    ["different host", credentialUrl.replace(project.databaseHost, "other.invalid")],
    ["different port", credentialUrl.replace(":5432/", ":6432/")],
    ["non-canonical port", credentialUrl.replace(":5432/", ":05432/")],
    ["different database", credentialUrl.replace("/postgres", "/other")],
    ["query parameter", `${credentialUrl}?${["ssl", "mode=dis", "able"].join("")}`],
    ["fragment", `${credentialUrl}#other`],
  ])("rejects a database URL with %s", (_label, value) => {
    expectLoaderError(() => validateDatabaseUrl(value, project), "credential-target");
  });

  it.each([
    ["missing URL", undefined],
    ["different host", "https://other.invalid"],
    ["wrong protocol", `http://${project.apiHost}`],
    ["unexpected path", `https://${project.apiHost}/other`],
    ["query", `https://${project.apiHost}?x=1`],
    ["empty query", `https://${project.apiHost}?`],
    ["explicit port", `https://${project.apiHost}:443`],
  ])("rejects a public project URL with %s", (_label, value) => {
    expectLoaderError(() => validatePublicProjectUrl(value, project), "public-url");
  });

  it("accepts only one absolute credential-file path on macOS", () => {
    expect(parseCredentialFileArgument([externalPath], "darwin")).toBe(externalPath);
    expectLoaderError(() => parseCredentialFileArgument([], "darwin"), "usage");
    expectLoaderError(() => parseCredentialFileArgument([externalPath, "/tmp/other"], "darwin"), "usage");
    expectLoaderError(() => parseCredentialFileArgument(["relative-file"], "darwin"), "credential-path");
    expectLoaderError(() => parseCredentialFileArgument([externalPath], "win32"), "mac-only");
  });

  it("reads a permission-restricted file through one no-follow descriptor", async () => {
    const fileOperations = makeFileOperations({ onOpen: (flags) => {
      expect(flags & fsConstants.O_NOFOLLOW).toBe(fsConstants.O_NOFOLLOW);
    } });
    const { result } = makeRun({ fileOperations });
    await expect(result).resolves.toBe(0);
    expect(fileOperations.open).toHaveBeenCalledOnce();
  });

  it.each([
    ["wrong owner", { uid: 502 }, "credential-permissions"],
    ["hard-link alias", { nlink: 2 }, "credential-permissions"],
    ["group-readable", { mode: 0o100440 }, "credential-permissions"],
    ["executable", { mode: 0o100500 }, "credential-permissions"],
    ["special permission bit", { mode: 0o104400 }, "credential-permissions"],
    ["directory", { isFile: () => false }, "credential-format"],
  ])("rejects unsafe credential-file metadata (%s)", async (_label, metadata, code) => {
    const { result } = makeRun({
      fileOperations: makeFileOperations({ handleMetadata: makeMetadata(metadata) }),
    });
    await expect(result).rejects.toMatchObject({ code });
  });

  it("rejects path substitution and descriptor/path identity mismatches", async () => {
    let credentialPathLookups = 0;
    const changedPath = makeRun({
      fileOperations: makeFileOperations({
        realpath: async (path) => {
          if (path === externalPath && credentialPathLookups++ > 0) return "/tmp/replaced-credential";
          return path;
        },
      }),
    });
    await expect(changedPath.result).rejects.toMatchObject({ code: "credential-path" });

    const changedIdentity = makeRun({
      fileOperations: makeFileOperations({ pathMetadata: makeMetadata({ ino: 9 }) }),
    });
    await expect(changedIdentity.result).rejects.toMatchObject({ code: "credential-path" });
  });

  it("rejects a hard-link count change between descriptor and path checks", async () => {
    const { result } = makeRun({
      fileOperations: makeFileOperations({
        pathMetadata: makeMetadata({ nlink: 2 }),
      }),
    });
    await expect(result).rejects.toMatchObject({ code: "credential-path" });
  });

  it("rejects credential paths resolving inside the repository or workspace", async () => {
    const insideRepo = makeRun({
      fileOperations: makeFileOperations({
        realpath: async (path) => (path === externalPath ? "/repo/inside" : path),
      }),
    });
    await expect(insideRepo.result).rejects.toMatchObject({ code: "credential-path" });

    const insideWorkspace = makeRun({
      credentialPath: "/workspace/credential",
      workspaceRoot: "/workspace",
    });
    await expect(insideWorkspace.result).rejects.toMatchObject({ code: "credential-path" });
  });

  it("passes only the validated values to the fixed npm command and sanitizes npm execution", async () => {
    const { result, captured, snapshotReader } = makeRun();
    await expect(result).resolves.toBe(0);
    expect(snapshotReader).toHaveBeenCalledWith(credentialUrl);
    expect(captured.command).toBe("/nvm/bin/npm");
    expect(captured.args).toEqual([
      "run",
      "test:supabase",
      "--",
      "tests/supabase/admin-registry.supabase.spec.ts",
    ]);
    expect(captured.options).toMatchObject({
      cwd: repoRoot,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
    });
    expect(captured.options?.env).toMatchObject({
      NODE_ENV: "test",
      PATH: "/nvm/bin:/usr/bin:/bin:/usr/sbin:/sbin",
      [databaseUrlName]: credentialUrl,
      [publicUrlName]: publicUrl,
      npm_config_userconfig: "/dev/null",
      npm_config_globalconfig: "/dev/null",
      npm_config_script_shell: "/bin/sh",
      npm_config_ignore_scripts: "false",
      npm_config_node_options: "",
      npm_config_logs_max: "0",
    });
    expect(captured.options?.env).not.toHaveProperty("CI");
    expect(captured.options?.env).not.toHaveProperty("SHELL");
    expect(captured.options?.env).not.toHaveProperty("TERM");
    expect(captured.options?.env).not.toHaveProperty(tlsOverrideName);
    expect(captured.options?.env).not.toHaveProperty(pgsslModeName);
    expect(captured.options?.env).not.toHaveProperty("NODE_OPTIONS");
    expect(captured.liveEnvironment).not.toHaveProperty(databaseUrlName);
    expect(captured.liveEnvironment).not.toHaveProperty(publicUrlName);
  });

  it("rejects startup Node options, missing or incorrect public input, and TLS weakening", async () => {
    const startupOptions = makeRun({ nodeOptions: "--require=hostile-preload" });
    await expect(startupOptions.result).rejects.toMatchObject({ code: "node-options" });

    const missing = makeRun({ snapshot: { supabaseUrl: undefined } });
    await expect(missing.result).rejects.toMatchObject({ code: "public-url" });

    const incorrect = makeRun({ snapshot: { supabaseUrl: "https://other.invalid" } });
    await expect(incorrect.result).rejects.toMatchObject({ code: "public-url" });

    const tlsDisabled = makeRun({ snapshot: { tlsRejectUnauthorized: "0" } });
    await expect(tlsDisabled.result).rejects.toMatchObject({ code: "tls-override" });

    const pgsslPresent = makeRun({ snapshot: { pgsslNames: ["PGSSLMODE"] } });
    await expect(pgsslPresent.result).rejects.toMatchObject({ code: "pgssl-present" });
  });

  it("rejects non-24 runtimes and mismatched database environment handoff", async () => {
    const wrongNode = makeRun({ nodeVersion: "v26.0.0" });
    await expect(wrongNode.result).rejects.toMatchObject({ code: "node-baseline" });

    const mismatchedSnapshot = makeRun({
      snapshot: { databaseUrl: "inherited-database-url-canary" },
    });
    await expect(mismatchedSnapshot.result).rejects.toMatchObject({ code: "environment-handoff" });
  });

  it("forwards the exit status and SIGQUIT, then removes listeners and secret environment entries", async () => {
    const failedChild = makeRun({ exitCode: 7 });
    await expect(failedChild.result).resolves.toBe(7);

    const signalSource = new EventEmitter();
    let markSpawned!: () => void;
    const spawned = new Promise<void>((resolvePromise) => {
      markSpawned = resolvePromise;
    });
    let child: ReturnType<typeof makeChild> | undefined;
    let childEnvironment: NodeJS.ProcessEnv | undefined;
    const interrupted = makeRun({
      signalSource,
      spawnProcess: (_command, _args, spawnOptions) => {
        childEnvironment = spawnOptions.env;
        child = makeChild();
        markSpawned();
        expect(spawnOptions.stdio).toEqual(["ignore", "pipe", "pipe"]);
        return child;
      },
    });
    let settled = false;
    const status = interrupted.result.then((value) => {
      settled = true;
      return value;
    });
    await spawned;
    child?.emit("spawn");
    signalSource.emit("SIGQUIT");
    child?.stdout.end();
    child?.stderr.end();
    await new Promise<void>((resolvePromise) => setImmediate(resolvePromise));
    expect(settled).toBe(false);
    child?.emit("close", null, "SIGQUIT");
    await expect(status).resolves.toBe(131);
    expect(child?.killedWith).toEqual(["SIGQUIT"]);
    expect(signalSource.listenerCount("SIGQUIT")).toBe(0);
    expect(childEnvironment).toBeDefined();
    expect(childEnvironment).not.toHaveProperty(databaseUrlName);
  });

  it("escalates failed signal forwarding and waits for child close", async () => {
    const signalSource = new EventEmitter();
    let child: ReturnType<typeof makeChild> | undefined;
    const interrupted = makeRun({
      signalSource,
      spawnProcess: () => {
        child = makeChild();
        child.killBehavior = () => {
          throw new Error("synthetic kill failure");
        };
        setImmediate(() => {
          child?.emit("spawn");
          signalSource.emit("SIGTERM");
          child?.stdout.end();
          child?.stderr.end();
          child?.emit("close", null, "SIGTERM");
        });
        return child;
      },
    });
    await expect(interrupted.result).resolves.toBe(1);
    expect(child?.killedWith).toEqual(["SIGTERM", "SIGKILL"]);
  });

  it("handles spawn errors without exposing output or releasing the child environment early", async () => {
    const syncSpawnError = makeRun({
      spawnProcess: () => {
        throw new Error("synthetic synchronous spawn error");
      },
    });
    await expect(syncSpawnError.result).rejects.toMatchObject({ code: "child-start" });

    const childError = makeRun({
      spawnProcess: () => {
        const child = makeChild();
        setImmediate(() => {
          child.emit("error", new Error("synthetic spawn error"));
          child.stdout.end();
          child.stderr.end();
          child.emit("close", null, null);
        });
        return child;
      },
    });
    await expect(childError.result).resolves.toBe(1);
  });

  it("keeps the handoff alive until a post-spawn child error closes", async () => {
    let markSpawned!: () => void;
    const spawned = new Promise<void>((resolvePromise) => {
      markSpawned = resolvePromise;
    });
    let child: ReturnType<typeof makeChild> | undefined;
    const failedChild = makeRun({
      spawnProcess: () => {
        child = makeChild();
        markSpawned();
        return child;
      },
    });
    let settled = false;
    const status = failedChild.result.then((value) => {
      settled = true;
      return value;
    });
    await spawned;
    child?.emit("spawn");
    child?.emit("error", new Error("synthetic post-spawn child error"));
    expect(child?.killedWith).toEqual(["SIGKILL"]);
    child?.stdout.end();
    child?.stderr.end();
    await new Promise<void>((resolvePromise) => setImmediate(resolvePromise));
    expect(settled).toBe(false);
    child?.emit("close", null, "SIGKILL");
    await expect(status).resolves.toBe(1);
  });

  it("emits only allowlisted test diagnostics and never raw child output", async () => {
    const report = vi.fn();
    const { result } = makeRun({
      stdout: `credential ${"nonfunctional-password-canary"}\nTests 4 passed (4)\n`,
      stderr: "unrecognized output containing nonfunctional-password-canary\n",
      reportSafeDiagnostic: report,
    });
    await expect(result).resolves.toBe(0);
    expect(report).toHaveBeenCalledWith("Tests: 4 passed");
    expect(report.mock.calls.flat().join(" ")).not.toContain("nonfunctional-password-canary");

    const safeLines = safeTestDiagnostics(
      bytes("unknown output with nonfunctional-password-canary"),
      bytes(""),
    );
    expect(safeLines).toEqual(["No recognized safe test diagnostics; child output was withheld."]);
    expect(safeLines.join(" ")).not.toContain("nonfunctional-password-canary");
  });
});
