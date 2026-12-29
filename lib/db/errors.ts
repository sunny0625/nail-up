import { SAFE_ERROR_MESSAGES, type AppError, type AppErrorCode } from "@/lib/db/result";

/**
 * Maps an unknown Supabase / PostgREST / Postgres / Storage error to an
 * `AppError` (nail-up-supabase-foundation; Requirements 19.4, 19.5 and 19.6).
 *
 * The result never carries raw error text, only `{ code, message }` where the
 * message is the fixed safe sentence for the code. Zod and configuration
 * errors are not recognised here; callers use `fail("validation" | "config")`.
 *
 * This module imports no `server-only`, no Supabase package and no React.
 */

const INVALID_TRANSITION_MARKER = "nailup:invalid_transition";

/** Assumption: SQLSTATE and PostgREST codes arrive as exact strings in `code`. */
const CODE_MAP: Readonly<Record<string, AppErrorCode>> = {
  "23514": "validation", // check_violation
  "23502": "validation", // not_null_violation
  "22001": "validation", // string_data_right_truncation
  "22P02": "validation", // invalid_text_representation
  "23505": "conflict", // unique_violation
  "23503": "conflict", // foreign_key_violation
  "42501": "forbidden", // insufficient_privilege (RLS)
  PGRST116: "not_found", // no rows for a single-object request
};

/**
 * Assumption, to be verified against the package once it is installed: storage
 * errors are identified by `__isStorageError === true` or one of these names.
 */
const STORAGE_ERROR_NAMES: readonly string[] = ["StorageError", "StorageApiError", "StorageUnknownError"];

function toAppError(code: AppErrorCode): AppError {
  return { code, message: SAFE_ERROR_MESSAGES[code] };
}

/** Reads one property without throwing, so a throwing getter hides nothing else. */
function readProperty(source: object, key: string): unknown {
  try {
    return (source as Record<string, unknown>)[key];
  } catch {
    return undefined;
  }
}

function includesMarker(value: unknown): boolean {
  return typeof value === "string" && value.includes(INVALID_TRANSITION_MARKER);
}

function isHttp401(value: unknown): boolean {
  return value === 401 || value === "401";
}

/**
 * Precedence (assumption, deterministic):
 * 1. invalid-transition marker in `message`, `details` or `hint` -> conflict
 * 2. exact string `code` match -> see CODE_MAP
 * 3. HTTP 401 in `status` or `statusCode` -> unauthenticated (the only JWT detection)
 * 4. storage markers (strict equality only) -> storage
 * 5. anything else -> database
 *
 * Never throws.
 */
export function mapSupabaseError(error: unknown): AppError {
  try {
    if (typeof error !== "object" || error === null) return toAppError("database");

    if (
      includesMarker(readProperty(error, "message")) ||
      includesMarker(readProperty(error, "details")) ||
      includesMarker(readProperty(error, "hint"))
    ) {
      return toAppError("conflict");
    }

    const code = readProperty(error, "code");
    if (typeof code === "string" && Object.prototype.hasOwnProperty.call(CODE_MAP, code)) {
      return toAppError(CODE_MAP[code]);
    }

    if (isHttp401(readProperty(error, "status")) || isHttp401(readProperty(error, "statusCode"))) {
      return toAppError("unauthenticated");
    }

    const name = readProperty(error, "name");
    if (
      readProperty(error, "__isStorageError") === true ||
      (typeof name === "string" && STORAGE_ERROR_NAMES.includes(name))
    ) {
      return toAppError("storage");
    }

    return toAppError("database");
  } catch {
    return toAppError("database");
  }
}
