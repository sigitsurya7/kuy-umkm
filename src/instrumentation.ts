import type { Instrumentation } from "next";

/**
 * Every server error Next.js captures (render, route handler, proxy) becomes
 * one structured JSON line on stderr, collected by PM2 (docs/deployment.md →
 * Logs). The `digest` is the reference shown to users on the error page, so
 * a report like "kode 1234567" can be matched to the stack trace here.
 * Request headers are not logged: they carry session cookies.
 */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  const err = error instanceof Error ? error : null;
  const digest = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : undefined;
  console.error(
    JSON.stringify({
      ts: new Date().toISOString(),
      level: "error",
      message: "request_error",
      digest,
      method: request.method,
      // Path only: query strings can contain tokens (e.g. order status links).
      path: request.path.split("?")[0],
      route: context.routePath,
      routeType: context.routeType,
      error: err ? { name: err.name, message: err.message, stack: err.stack } : String(error),
    }),
  );
};
