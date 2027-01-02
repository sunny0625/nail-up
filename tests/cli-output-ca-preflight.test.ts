// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  APPROVED_CA_FINGERPRINT,
  APPROVED_CA_PATH,
  createCaPreflightVerifier,
  hasSingleCertificatePemBlock,
  type CaPreflightDependencies,
  type CaFileHandle,
  type CaFileMetadata,
} from "./supabase/support/cli-ca-preflight";

const SYNTHETIC_CERTIFICATE = new TextEncoder().encode("synthetic-x509-certificate");

function regularFile(): CaFileMetadata {
  return {
    isFile: () => true,
    isSymbolicLink: () => false,
  };
}

function makeFileHandle(
  overrides: Partial<CaFileHandle> = {},
): CaFileHandle {
  return {
    stat: vi.fn(async () => regularFile()),
    readFile: vi.fn(async () => SYNTHETIC_CERTIFICATE),
    close: vi.fn(async () => undefined),
    ...overrides,
  };
}

function dependencies(
  overrides: Partial<CaPreflightDependencies> = {},
): CaPreflightDependencies {
  return {
    open: vi.fn(async () => makeFileHandle()),
    parseCertificate: vi.fn(() => ({ fingerprint256: APPROVED_CA_FINGERPRINT })),
    ...overrides,
  };
}

describe("approved CA preflight", () => {
  it("accepts only a single PEM certificate block with no trailing content", () => {
    const pem = new TextEncoder().encode(
      "-----BEGIN CERTIFICATE-----\nQUJD\n-----END CERTIFICATE-----\n",
    );
    expect(hasSingleCertificatePemBlock(pem)).toBe(true);
    expect(
      hasSingleCertificatePemBlock(
        new TextEncoder().encode(
          "-----BEGIN CERTIFICATE-----\nQUJD\n-----END CERTIFICATE-----\nextra",
        ),
      ),
    ).toBe(false);
    expect(
      hasSingleCertificatePemBlock(
        new TextEncoder().encode(
          "-----BEGIN CERTIFICATE-----\nQUJD\n-----END CERTIFICATE-----\n-----BEGIN CERTIFICATE-----\nREVG\n-----END CERTIFICATE-----\n",
        ),
      ),
    ).toBe(false);
  });

  it("accepts only the exact approved path and a regular-file certificate with the pinned fingerprint", async () => {
    const deps = dependencies();
    const verify = createCaPreflightVerifier(deps);

    await expect(verify(APPROVED_CA_PATH)).resolves.toEqual({ ok: true });
    expect(deps.open).toHaveBeenCalledExactlyOnceWith(APPROVED_CA_PATH);
    expect(deps.parseCertificate).toHaveBeenCalledExactlyOnceWith(SYNTHETIC_CERTIFICATE);

    const wrongPathDeps = dependencies();
    const rejectWrongPath = createCaPreflightVerifier(wrongPathDeps);
    await expect(rejectWrongPath(`${APPROVED_CA_PATH}.alternate`)).resolves.toEqual({
      ok: false,
      code: "ca-path",
    });
    expect(wrongPathDeps.open).not.toHaveBeenCalled();
  });

  it.each([
    ["directory", { isFile: () => false, isSymbolicLink: () => false }],
    ["symbolic link", { isFile: () => false, isSymbolicLink: () => true }],
  ])("rejects a CA path that is a %s", async (_label, metadata) => {
    const file = makeFileHandle({ stat: vi.fn(async () => metadata) });
    const deps = dependencies({ open: vi.fn(async () => file) });
    const verify = createCaPreflightVerifier(deps);

    await expect(verify(APPROVED_CA_PATH)).resolves.toEqual({
      ok: false,
      code: "ca-file",
    });
    expect(file.readFile).not.toHaveBeenCalled();
    expect(file.close).toHaveBeenCalledExactlyOnceWith();
  });

  it("fails closed on missing-file and metadata errors without exposing filesystem details", async () => {
    const errorCanary = "synthetic filesystem detail";
    const missingDeps = dependencies({
      open: vi.fn(async () => {
        throw new Error(errorCanary);
      }),
    });
    const missingVerify = createCaPreflightVerifier(missingDeps);
    const missing = await missingVerify(APPROVED_CA_PATH);

    const metadataErrorFile = makeFileHandle({
      stat: vi.fn(async () => {
        throw new Error(errorCanary);
      }),
    });
    const metadataErrorDeps = dependencies({
      open: vi.fn(async () => metadataErrorFile),
    });
    const metadataErrorVerify = createCaPreflightVerifier(metadataErrorDeps);
    const metadataError = await metadataErrorVerify(APPROVED_CA_PATH);

    const readErrorFile = makeFileHandle({
      readFile: vi.fn(async () => {
        throw new Error(errorCanary);
      }),
    });
    const readErrorDeps = dependencies({
      open: vi.fn(async () => readErrorFile),
    });
    const readErrorVerify = createCaPreflightVerifier(readErrorDeps);
    const readError = await readErrorVerify(APPROVED_CA_PATH);

    expect(missing).toEqual({ ok: false, code: "ca-file" });
    expect(metadataError).toEqual({ ok: false, code: "ca-file" });
    expect(readError).toEqual({ ok: false, code: "ca-content" });
    expect(metadataErrorFile.close).toHaveBeenCalledExactlyOnceWith();
    expect(readErrorFile.close).toHaveBeenCalledExactlyOnceWith();
    expect(JSON.stringify([missing, metadataError, readError])).not.toContain(errorCanary);

    const closeErrorFile = makeFileHandle({
      close: vi.fn(async () => {
        throw new Error(errorCanary);
      }),
    });
    const closeErrorVerify = createCaPreflightVerifier(
      dependencies({ open: vi.fn(async () => closeErrorFile) }),
    );
    const closeError = await closeErrorVerify(APPROVED_CA_PATH);
    expect(closeError).toEqual({ ok: false, code: "ca-file" });
    expect(JSON.stringify(closeError)).not.toContain(errorCanary);
  });

  it("rejects empty or malformed certificate data", async () => {
    const emptyFile = makeFileHandle({ readFile: vi.fn(async () => new Uint8Array()) });
    const emptyDeps = dependencies({
      open: vi.fn(async () => emptyFile),
    });
    const emptyVerify = createCaPreflightVerifier(emptyDeps);
    await expect(emptyVerify(APPROVED_CA_PATH)).resolves.toEqual({
      ok: false,
      code: "ca-content",
    });
    expect(emptyDeps.parseCertificate).not.toHaveBeenCalled();
    expect(emptyFile.close).toHaveBeenCalledExactlyOnceWith();

    const parseCanary = "synthetic certificate parser detail";
    const malformedDeps = dependencies({
      parseCertificate: vi.fn(() => {
        throw new Error(parseCanary);
      }),
    });
    const malformedVerify = createCaPreflightVerifier(malformedDeps);
    const malformed = await malformedVerify(APPROVED_CA_PATH);
    expect(malformed).toEqual({ ok: false, code: "ca-content" });
    expect(JSON.stringify(malformed)).not.toContain(parseCanary);
  });

  it("rejects a certificate whose parsed SHA-256 fingerprint does not match", async () => {
    const deps = dependencies({
      parseCertificate: vi.fn(() => ({
        fingerprint256: "00:00:00:00:00:00:00:00",
      })),
    });
    const verify = createCaPreflightVerifier(deps);

    await expect(verify(APPROVED_CA_PATH)).resolves.toEqual({
      ok: false,
      code: "ca-fingerprint",
    });
  });

  it("uses only injected synthetic dependencies and never logs certificate or error data", async () => {
    const certificateCanary = "synthetic certificate content canary";
    const errorCanary = "synthetic filesystem error canary";
    const deps = dependencies({
      open: vi.fn(async () =>
        makeFileHandle({
          readFile: vi.fn(async () => new TextEncoder().encode(certificateCanary)),
        }),
      ),
      parseCertificate: vi.fn(() => {
        throw new Error(errorCanary);
      }),
    });
    const verify = createCaPreflightVerifier(deps);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    try {
      const result = await verify(APPROVED_CA_PATH);
      const safeResult = JSON.stringify(result);
      expect(result).toEqual({ ok: false, code: "ca-content" });
      expect(safeResult).not.toContain(certificateCanary);
      expect(safeResult).not.toContain(errorCanary);
      expect(log).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
      expect(Object.keys(deps).sort()).toEqual(["open", "parseCertificate"]);
    } finally {
      log.mockRestore();
      error.mockRestore();
      warn.mockRestore();
    }
  });
});
