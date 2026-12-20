/**
 * Application errors carry a stable machine-readable code and an HTTP status.
 * Messages are user-facing (Bahasa Indonesia) because they are shown in the UI;
 * anything not an AppError is treated as an internal error and never leaked.
 */
export type ErrorCode =
  | "VALIDATION_FAILED"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "INSUFFICIENT_STOCK"
  | "RATE_LIMITED"
  | "CSRF_REJECTED"
  | "TENANT_SUSPENDED"
  | "UPSTREAM_FAILED"
  | "INTERNAL";

const STATUS: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 422,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INSUFFICIENT_STOCK: 409,
  RATE_LIMITED: 429,
  CSRF_REJECTED: 403,
  TENANT_SUSPENDED: 423,
  UPSTREAM_FAILED: 502,
  INTERNAL: 500,
};

export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
    this.status = STATUS[code];
  }
}

export const notFound = (what = "Data") => new AppError("NOT_FOUND", `${what} tidak ditemukan.`);
export const forbidden = (message = "Anda tidak memiliki izin untuk tindakan ini.") =>
  new AppError("FORBIDDEN", message);
export const unauthenticated = (message = "Silakan masuk terlebih dahulu.") =>
  new AppError("UNAUTHENTICATED", message);
export const conflict = (message: string, details?: Record<string, unknown>) =>
  new AppError("CONFLICT", message, details);
