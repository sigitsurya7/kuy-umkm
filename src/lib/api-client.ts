/**
 * Browser-side client for the /api/v1 dashboard API.
 * - Parses the { data } / { error } envelope.
 * - On an expired access token, refreshes once and retries the request.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string[] | undefined>,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Envelope<T> = { data: T } | { error: { code: string; message: string; details?: Record<string, unknown> } };

let refreshing: Promise<boolean> | null = null;

function refreshOnce(): Promise<boolean> {
  // Concurrent 401s share one refresh request.
  refreshing ??= fetch("/api/v1/auth/refresh", { method: "POST", credentials: "same-origin" })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export async function api<T>(
  path: string,
  init: { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown } = {},
  retry = true,
): Promise<T> {
  const { body } = init;
  const res = await fetch(path, {
    method: init.method ?? "GET",
    credentials: "same-origin",
    // FormData sets its own multipart boundary header.
    headers: body === undefined || body instanceof FormData ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  });

  let payload: Envelope<T> | null = null;
  try {
    payload = (await res.json()) as Envelope<T>;
  } catch {
    // Non-JSON (e.g. proxy error page) handled below.
  }

  if (res.status === 401 && retry && path !== "/api/v1/auth/refresh") {
    if (await refreshOnce()) return api<T>(path, init, false);
    // Full navigation on purpose: the session is gone, so all client state is discarded.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
  }

  if (payload && "data" in payload && res.ok) return payload.data;

  if (payload && "error" in payload) {
    const { code, message, details } = payload.error;
    const fields = (details?.fields ?? undefined) as Record<string, string[] | undefined> | undefined;
    throw new ApiError(res.status, code, message, fields, details);
  }
  throw new ApiError(res.status, "INTERNAL", "Tidak dapat terhubung ke server. Periksa koneksi Anda.");
}

export type UploadedMedia = { id: string; url: string; width: number; height: number };

export async function uploadMedia(tenantId: string, file: File): Promise<UploadedMedia> {
  const form = new FormData();
  form.set("file", file);
  const { media } = await api<{ media: UploadedMedia }>(`/api/v1/tenants/${tenantId}/media`, { method: "POST", body: form });
  return media;
}
