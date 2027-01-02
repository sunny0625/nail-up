import { X509Certificate } from "node:crypto";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { TextDecoder } from "node:util";

export const APPROVED_CA_PATH = join(
  homedir(),
  ".supabase",
  "nail-up-dev",
  "prod-ca-2021.crt",
);
export const APPROVED_CA_FINGERPRINT =
  "80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA";
const SINGLE_CERTIFICATE_PEM =
  /^-----BEGIN CERTIFICATE-----\r?\n(?:[A-Za-z0-9+/]{1,64}={0,2}\r?\n)+-----END CERTIFICATE-----\r?\n?$/;

export type CaPreflightFailureCode =
  | "ca-path"
  | "ca-file"
  | "ca-content"
  | "ca-fingerprint";

export type CaPreflightResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: CaPreflightFailureCode };

export type CaFileMetadata = {
  isFile(): boolean;
  isSymbolicLink(): boolean;
};

export type CaFileHandle = {
  stat(): Promise<CaFileMetadata>;
  readFile(): Promise<Uint8Array>;
  close(): Promise<void>;
};

export type CaPreflightDependencies = {
  open(path: string): Promise<CaFileHandle>;
  parseCertificate(contents: Uint8Array): { readonly fingerprint256: string };
};

export type CaPreflightVerifier = (path: unknown) => Promise<CaPreflightResult>;

export function isApprovedCaPath(value: unknown): value is string {
  return typeof value === "string" && value === APPROVED_CA_PATH;
}

export function hasSingleCertificatePemBlock(contents: Uint8Array): boolean {
  try {
    return SINGLE_CERTIFICATE_PEM.test(new TextDecoder("utf-8", { fatal: true }).decode(contents));
  } catch {
    return false;
  }
}

export function createCaPreflightVerifier(
  dependencies: CaPreflightDependencies,
): CaPreflightVerifier {
  return async (path: unknown): Promise<CaPreflightResult> => {
    if (!isApprovedCaPath(path)) return { ok: false, code: "ca-path" };

    let file: CaFileHandle;
    try {
      file = await dependencies.open(path);
    } catch {
      return { ok: false, code: "ca-file" };
    }

    let result: CaPreflightResult;
    try {
      result = await verifyOpenedCaFile(file, dependencies.parseCertificate);
    } catch {
      result = { ok: false, code: "ca-content" };
    }

    try {
      await file.close();
    } catch {
      return { ok: false, code: "ca-file" };
    }

    return result;
  };
}

async function verifyOpenedCaFile(
  file: CaFileHandle,
  parseCertificate: CaPreflightDependencies["parseCertificate"],
): Promise<CaPreflightResult> {
  let isRegularFile: boolean;
  try {
    const metadata = await file.stat();
    isRegularFile = metadata.isFile() && !metadata.isSymbolicLink();
  } catch {
    return { ok: false, code: "ca-file" };
  }

  if (!isRegularFile) return { ok: false, code: "ca-file" };

  let contents: Uint8Array;
  try {
    contents = await file.readFile();
  } catch {
    return { ok: false, code: "ca-content" };
  }

  if (!(contents instanceof Uint8Array) || contents.byteLength === 0) {
    return { ok: false, code: "ca-content" };
  }

  try {
    const certificate = parseCertificate(contents);
    if (certificate.fingerprint256 !== APPROVED_CA_FINGERPRINT) {
      return { ok: false, code: "ca-fingerprint" };
    }
  } catch {
    return { ok: false, code: "ca-content" };
  }

  return { ok: true };
}

export const verifyApprovedCaFile = createCaPreflightVerifier({
  open: async (path) => open(path, constants.O_RDONLY | constants.O_NOFOLLOW),
  parseCertificate: (contents) => {
    if (!hasSingleCertificatePemBlock(contents)) throw new Error("invalid-ca-pem");
    return { fingerprint256: new X509Certificate(Buffer.from(contents)).fingerprint256 };
  },
});
