/**
 * Result and error model for server-side data access (nail-up-supabase-foundation;
 * Requirements 19.4, 19.5 and 19.6).
 *
 * Data-access functions return a `Result<T>` instead of throwing. The message
 * on every `AppError` is always one of the fixed, safe sentences below. It is
 * never built from input, database text, or any other raw error text.
 *
 * This module imports no `server-only`, no Supabase package and no React.
 */

export type AppErrorCode =
  | "validation"
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "storage"
  | "database"
  | "config";

export type AppError = {
  code: AppErrorCode;
  /** Always the fixed safe sentence for `code`. */
  message: string;
  /** Caller-supplied, per-field messages. Only used with `validation`. */
  fieldErrors?: Record<string, string[]>;
};

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError };

/** Fixed user-facing sentences (Canadian English), indexed by error code. */
export const SAFE_ERROR_MESSAGES: Readonly<Record<AppErrorCode, string>> = {
  validation: "Some of the information provided is not valid. Please check it and try again.",
  unauthenticated: "You need to sign in to continue.",
  forbidden: "You do not have permission to do that.",
  not_found: "We could not find what you were looking for.",
  conflict: "That change conflicts with existing information. Please review it and try again.",
  storage: "The file could not be processed. Please try again.",
  database: "Something went wrong on our side. Please try again later.",
  config: "The service is not configured correctly.",
};

/** Builds a success result. */
export function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

/**
 * Builds a failure result. The message is always the fixed sentence for
 * `code`. `fieldErrors` is optional and supplied by the caller.
 */
export function fail<T = never>(code: AppErrorCode, fieldErrors?: Record<string, string[]>): Result<T> {
  const error: AppError = { code, message: SAFE_ERROR_MESSAGES[code] };
  if (fieldErrors !== undefined) error.fieldErrors = fieldErrors;
  return { ok: false, error };
}
