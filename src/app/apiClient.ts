export interface ApiErrorBody {
  code: string;
  messageKey: string;
  message: string;
}

export type ApiResponse<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiErrorBody };

export async function apiFetch<T>(
  input: string,
  init?: RequestInit
): Promise<ApiResponse<T>> {
  try {
    const res = await fetch(input, {
      credentials: "include",
      ...init,
      headers: {
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...(init?.headers ?? {}),
      },
    });
    const json = (await res.json()) as ApiResponse<T>;
    return json;
  } catch (error) {
    return {
      ok: false,
      error: {
        code: "NETWORK_ERROR",
        messageKey: "common.errorGeneric",
        message: error instanceof Error ? error.message : "Network error",
      },
    };
  }
}
