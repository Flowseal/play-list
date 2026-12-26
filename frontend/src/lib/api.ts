const API_BASE_URL =
  import.meta.env.VITE_BACKEND_URL
  ?? import.meta.env.VITE_API_URL
  ?? "http://localhost:8000";

type ApiRequestOptions = {
  skipAuthRefresh?: boolean;
  signal?: AbortSignal;
};

type TokenRefreshHandler = () => Promise<boolean>;

let tokenRefreshHandler: TokenRefreshHandler | null = null;
let activeTokenRefreshPromise: Promise<boolean> | null = null;

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const buildInit = (init?: RequestInit): RequestInit => {
  const headers = new Headers(init?.headers ?? {});
  if (!headers.has("Content-Type") && init?.body) {
    headers.set("Content-Type", "application/json");
  }

  return {
    credentials: "include",
    ...init,
    headers,
  };
};

const parseResponse = async <T>(response: Response): Promise<T> => {
  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
};

const refreshAccessToken = async (): Promise<boolean> => {
  if (!tokenRefreshHandler) {
    return false;
  }

  if (!activeTokenRefreshPromise) {
    activeTokenRefreshPromise = tokenRefreshHandler()
      .catch(() => false)
      .finally(() => {
        activeTokenRefreshPromise = null;
      });
  }

  return activeTokenRefreshPromise;
};

const resolveErrorMessage = (
  payload: { detail?: string; message?: string; errors?: unknown } | undefined,
  status: number,
): string => {
  if (typeof payload?.detail === "string" && payload.detail.trim()) {
    return payload.detail;
  }

  if (typeof payload?.message === "string" && payload.message.trim()) {
    return payload.message;
  }

  if (Array.isArray(payload?.errors) && payload.errors.length > 0) {
    const firstError = payload.errors[0];
    if (typeof firstError === "string" && firstError.trim()) {
      return firstError;
    }
  }

  return `Request failed with status ${status}`;
};

const request = async <T>(
  path: string,
  init?: RequestInit,
  options?: ApiRequestOptions,
  hasRetried = false,
): Promise<T> => {
  const response = await fetch(`${API_BASE_URL}${path}`, buildInit({ ...init, signal: options?.signal }));
  const payload = await parseResponse<{ detail?: string; message?: string; errors?: unknown } & T>(response);

  if (!response.ok) {
    const isRefreshEndpoint = path.startsWith("/auth/refresh");
    if (
      response.status === 401
      && !options?.skipAuthRefresh
      && !isRefreshEndpoint
      && !hasRetried
    ) {
      const refreshed = await refreshAccessToken();
      if (refreshed) {
        return request<T>(path, init, { ...options, skipAuthRefresh: true }, true);
      }
    }

    const message = resolveErrorMessage(payload, response.status);
    throw new ApiError(response.status, message);
  }

  return payload as T;
};

export const setTokenRefreshHandler = (handler: TokenRefreshHandler | null): void => {
  tokenRefreshHandler = handler;
};

export const api = {
  get: <T>(path: string, options?: ApiRequestOptions) => request<T>(path, undefined, options),
  post: <T>(path: string, body?: unknown, options?: ApiRequestOptions) =>
    request<T>(path, {
      method: "POST",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }, options),
  patch: <T>(path: string, body?: unknown, options?: ApiRequestOptions) =>
    request<T>(path, {
      method: "PATCH",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }, options),
  delete: <T>(path: string, options?: ApiRequestOptions) =>
    request<T>(path, {
      method: "DELETE",
    }, options),
};

export { API_BASE_URL };
