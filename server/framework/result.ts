export type ErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "OIDC_ERROR"
  | "VALIDATION_ERROR"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

export interface AppError {
  code: ErrorCode;
  messageKey: string;
  message: string;
  statusCode: number;
  details?: Record<string, unknown> | undefined;
}

export type Result<T, E = AppError> =
  | { ok: true; data: T }
  | { ok: false; error: E };

export function ok<T>(data: T): Result<T, never> {
  return { ok: true, data };
}

export function err<E = AppError>(error: E): Result<never, E> {
  return { ok: false, error };
}

export function appError(
  code: ErrorCode,
  messageKey: string,
  message: string,
  statusCode: number,
  details?: Record<string, unknown>
): AppError {
  return details !== undefined
    ? { code, messageKey, message, statusCode, details }
    : { code, messageKey, message, statusCode };
}
