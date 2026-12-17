import type { Account, ApiError, ApiSuccess } from "@tig/contracts";

export class ApiRequestError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

type Method = "POST" | "PATCH" | "PUT" | "DELETE";

function apiFetch(path: string, init?: RequestInit) {
  return fetch(`/api/v1${path}`, { ...init, cache: "no-store", credentials: "same-origin" })
    .catch(() => { throw new ApiRequestError(0, "NETWORK_ERROR", "Could not reach the service. Try again."); });
}

function responseError(response: Response, json: unknown) {
  const error = json && typeof json === "object" && "error" in json ? (json as ApiError).error : undefined;
  return new ApiRequestError(response.status, error?.code ?? "REQUEST_FAILED",
    error?.message ?? "The service is currently unavailable. Try again.");
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(path, init);
  if (response.status === 204) return undefined as T;

  const json: ApiSuccess<T> | ApiError | null = await response.json().catch(() => null);
  if (response.ok && json && typeof json === "object" && "data" in json) return json.data;
  throw responseError(response, json);
}

async function mutateRequest<T>(path: string, body: BodyInit | undefined, contentType: string, method: Method): Promise<T> {
  async function send() {
    const { token } = await request<{ token: string }>("/auth/csrf");
    return request<T>(path, {
      method,
      headers: { "Content-Type": contentType, "X-CSRF-Token": token },
      body,
    });
  }
  try {
    return await send();
  } catch (error) {
    if (error instanceof ApiRequestError && error.code === "CSRF_REJECTED") return send();
    throw error;
  }
}

export const mutate = <T>(path: string, body?: object, method: Method = "POST") =>
  mutateRequest<T>(path, body ? JSON.stringify(body) : undefined, "application/json", method);

const authRequired = (error: unknown) => error instanceof ApiRequestError && error.code === "AUTH_REQUIRED";
let refreshInFlight: Promise<Account> | undefined;

function refreshAccount() {
  if (refreshInFlight) return refreshInFlight;

  async function resume() {
    try {
      return await request<Account>("/me");
    } catch (error) {
      if (!authRequired(error)) throw error;
    }
    try {
      return await mutate<Account>("/auth/refresh");
    } catch (error) {
      if (!(error instanceof ApiRequestError && error.code === "REFRESH_IN_PROGRESS")) throw error;
      await new Promise((resolve) => setTimeout(resolve, 350));
      return request<Account>("/me");
    }
  }

  const refresh = navigator.locks ? navigator.locks.request("tig-session-refresh", resume) : resume();
  refreshInFlight = Promise.resolve(refresh).finally(() => { refreshInFlight = undefined; });
  return refreshInFlight;
}

export async function authenticated<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (!authRequired(error)) throw error;
    await refreshAccount();
    return action();
  }
}

export const getAccount = () => authenticated(() => request<Account>("/me"));
export const publicGet = <T>(path: string) => request<T>(path);
export const publicMutation = <T>(path: string, body: object) =>
  request<T>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
export const accountGet = <T>(path: string) => authenticated(() => request<T>(path));
export const accountMutation = <T>(path: string, body: object, method?: Method) =>
  authenticated(() => mutate<T>(path, body, method));
export const accountUpload = <T>(path: string, file: File) =>
  authenticated(() => mutateRequest<T>(path, file, file.type, "POST"));

export function accountFile(path: string, contentTypes: readonly string[], errorCode = "INVALID_DOWNLOAD", message = "The file could not be downloaded.") {
  return authenticated(async () => {
    const response = await apiFetch(path);
    if (!response.ok) throw responseError(response, await response.json().catch(() => null));
    if (!contentTypes.includes(response.headers.get("Content-Type")?.split(";")[0] ?? "")) {
      throw new ApiRequestError(response.status, errorCode, message);
    }
    return response.blob();
  });
}

export const accountPdf = (path: string) =>
  accountFile(path, ["application/pdf"], "INVALID_PDF", "The PDF could not be downloaded.");

export function errorMessage(error: unknown) {
  return error instanceof ApiRequestError ? error.message : "Something went wrong. Try again.";
}
