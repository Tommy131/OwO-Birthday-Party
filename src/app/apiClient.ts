export interface ApiErrorBody {
  code: string;
  messageKey: string;
  message: string;
}

export type ApiResponse<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiErrorBody };

type Listener = () => void;
const sessionLostListeners = new Set<Listener>();

/** Called when the server no longer accepts the session (expired or signed out elsewhere). */
export function onSessionLost(listener: Listener): () => void {
  sessionLostListeners.add(listener);
  return () => sessionLostListeners.delete(listener);
}

function failure(code: string, messageKey: string, message: string): ApiResponse<never> {
  return { ok: false, error: { code, messageKey, message } };
}

/** Replies that never reached the app (proxy limits, gateway errors) are not JSON. */
function failureForStatus(status: number): ApiResponse<never> {
  if (status === 413) return failure("VALIDATION_ERROR", "common.fileTooLarge", "Too large");
  if (status === 429) return failure("RATE_LIMITED", "common.rateLimited", "Too many requests");
  if (status === 401) return failure("UNAUTHORIZED", "auth.unauthorized", "Signed out");
  return failure("SERVER_ERROR", "common.serverUnavailable", `HTTP ${status}`);
}

export async function apiFetch<T>(
  input: string,
  init?: RequestInit
): Promise<ApiResponse<T>> {
  let res: Response;
  try {
    res = await fetch(input, {
      credentials: "include",
      ...init,
      headers: {
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch (error) {
    return failure(
      "NETWORK_ERROR",
      "common.networkError",
      error instanceof Error ? error.message : "Network error"
    );
  }

  let result: ApiResponse<T>;
  try {
    result = (await res.json()) as ApiResponse<T>;
  } catch {
    result = failureForStatus(res.status);
  }
  if (!result.ok && result.error.code === "UNAUTHORIZED") {
    for (const listener of sessionLostListeners) {
      listener();
    }
  }
  return result;
}

/** JSON request shorthand used by the feature hooks. */
export function apiSend<T>(
  url: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  body?: object
): Promise<ApiResponse<T>> {
  return apiFetch<T>(url, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
}
